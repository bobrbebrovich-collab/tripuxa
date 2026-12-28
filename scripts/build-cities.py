"""Города приложения: ios/Resources/cities.json. Названия на языках приложения берутся из Overture и Викиданных, фото из Wikimedia Commons.

  pip install geonamescache pyarrow && python3 scripts/build-cities.py

Ответы сохраняются в .geo-cache/cities, повторный запуск продолжает работу. ONLY=file собирает файл из того, что уже есть.
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from base import CIS, EUROPE, RENAME, ROOT, cities, km, norm, popular

TMP = ROOT / '.geo-cache/cities'; TMP.mkdir(parents=True, exist_ok=True)
LANGS = ['ru', 'en', 'uk', 'be', 'kk', 'uz', 'tr', 'de', 'fr', 'es', 'it', 'pt', 'pl', 'ar', 'zh', 'ja', 'ko', 'hi']
AGENT = 'travel-app-dev/0.1 (testing)'
RESORT = {'TR', 'GR', 'HR', 'ME', 'ES', 'IT', 'PT', 'TH', 'GE', 'AM', 'EG', 'AE', 'MV', 'LK', 'VN', 'CY', 'MT', 'CH', 'AT', 'FR', 'TN', 'MA', 'DO', 'CU', 'MU', 'SC', 'AL', 'BG', 'SI', 'ID', 'MY', 'KH', 'JO', 'IL', 'QA', 'OM', 'IS', 'NO', 'CR', 'PA'}
CROWD = {'CN': 700, 'NG': 400, 'IN': 180, 'BR': 150, 'MX': 150, 'PH': 200, 'ID': 200, 'PK': 300, 'BD': 300, 'CD': 400, 'IR': 200}
SURE = {x[2] for x in RENAME.values()}  # номера, проверенные вручную
STORE = TMP / 'entities.json'


def least(cc):
    return CROWD.get(cc) or (20 if cc in CIS else 12 if cc in RESORT else 35 if cc in EUROPE else 100)


def api(host, **params):
    data = urllib.parse.urlencode({'format': 'json', 'formatversion': '2', 'maxlag': '30', **params}).encode()
    for i in range(12):
        time.sleep(1.5)  # один запрос за раз и с паузой: так просят Викиданные
        try:
            r = json.load(urllib.request.urlopen(urllib.request.Request(f'https://{host}/w/api.php', data=data, headers={'user-agent': AGENT}), timeout=60))
            if 'error' in r:
                raise ConnectionError(str(r['error'])[:200])
            return r
        except urllib.error.HTTPError as e:
            wait = max(10, min(120, float(e.headers.get('retry-after') or 30)))
            print(host, e.code, f'пауза {wait:.0f} с', flush=True)
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError) as e:
            print(host, str(e)[:120], flush=True)
            time.sleep(min(20, 5 + i))
    raise RuntimeError(f'{host} не отвечает')


def value(e, prop):
    return [x['mainsnak'].get('datavalue', {}).get('value') for x in sorted(e.get('claims', {}).get(prop, []), key=lambda x: x['rank'] != 'preferred') if x['rank'] != 'deprecated']


def entities(ids):
    """Названия, координаты и фото. Ошибочный номер отсеется по координатам."""
    r = api('www.wikidata.org', action='wbgetentities', props='labels|claims|sitelinks', languages='|'.join(LANGS), sitefilter='enwiki|ruwiki', ids='|'.join(ids))
    out = {}
    for k, e in r.get('entities', {}).items():
        at = next((v for v in value(e, 'P625') if v), None)
        out[k] = dict(labels={l: v['value'] for l, v in e.get('labels', {}).items()}, at=at and [at['latitude'], at['longitude']], photos=[v for v in value(e, 'P18') if isinstance(v, str)][:3], wiki=(e.get('sitelinks', {}).get('enwiki') or {}).get('title'))
    return out


def store():
    if STORE.exists():
        return json.loads(STORE.read_text())
    out = {}
    for f in TMP.glob('wd-*.json'):
        out |= json.loads(f.read_text())
    return out


def overture():
    """Города Overture: номер Викиданных и названия на многих языках одним файлом."""
    f = TMP / 'overture.json'
    if f.exists():
        return json.loads(f.read_text())
    import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs
    more = {}
    if os.environ.get('HTTPS_PROXY'): more['proxy_options'] = os.environ['HTTPS_PROXY']
    if os.environ.get('SSL_CERT_FILE'): more['tls_ca_file_path'] = os.environ['SSL_CERT_FILE']
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **more)
    data = ds.dataset(f"overturemaps-us-west-2/release/{os.environ.get('RELEASE', '2026-12-16.0')}/theme=divisions/type=division/", filesystem=s3, format='parquet')
    rows = data.to_table(columns=['names', 'wikidata', 'country', 'population', 'subtype', 'bbox'], filter=pc.field('subtype').isin(['locality', 'localadmin', 'county', 'region', 'macrohood']) & pc.field('wikidata').is_valid()).to_pylist()
    out = []
    for r in rows:
        common = dict((r['names'] or {}).get('common') or [])
        l = {k: common[k] for k in LANGS if k in common}
        if not l and not r['population']:
            continue
        out.append([r['wikidata'], r['country'], round(r['bbox']['ymin'], 3), round(r['bbox']['xmin'], 3), r['population'] or 0, r['subtype'], r['names']['primary'], l])
    f.write_text(json.dumps(out, ensure_ascii=False))
    return out


BAD = re.compile(r'\.(svg|gif|tiff?|pdf|webm|ogv)$|flag|coat|\bcoa\b|wappen|blason|escudo|bras[aã]o|\bmap\b|karte|locat|logo|seal of|emblem|герб|флаг|карта|satellite|landsat|sentinel|\bISS\b|NASA|aerial view of the airport', re.I)
COLLAGE = re.compile(r'montage|collage|коллаж|combined|composite', re.I)

# Где в Викиданных коллаж или случайный снимок, город показывает его главное место: статья английской Википедии
LANDMARK = {'Las Palmas de Gran Canaria': 'Playa de Las Canteras', 'Turin': 'Mole Antonelliana', 'Thessaloníki': 'White Tower of Thessaloniki', 'Odesa': 'Odesa Opera and Ballet Theater', 'Ufa': 'Monument to Salavat Yulayev', 'Makhachkala': 'Grand Mosque of Makhachkala', 'Volgograd': 'The Motherland Calls', 'Yaroslavl': 'Church of Elijah the Prophet, Yaroslavl', 'Jaipur': 'Hawa Mahal', 'Kolkata': 'Victoria Memorial, Kolkata', 'Baku': 'Flame Towers', 'Cusco': 'Cusco Cathedral', 'Chongqing': 'Hongya Cave', 'Krabi': 'Railay Beach', 'Hua Hin': 'Mrigadayavan Palace', 'Kathmandu': 'Boudhanath', 'Porto': 'Dom Luís I Bridge', 'Cancún': 'Isla Mujeres', 'Agra': 'Taj Mahal', "Xi'an": 'Giant Wild Goose Pagoda', 'Podgorica': 'Millennium Bridge (Podgorica)', 'Aktau': 'Aktau'}
SCENES = TMP / 'scenes.json'


def scenes():
    if not SCENES.exists() and os.environ.get('ONLY') != 'file':
        r = api('en.wikipedia.org', action='query', prop='pageimages', piprop='name', pilimit='50', redirects='1', titles='|'.join(LANDMARK.values()))
        back = {x['to']: x['from'] for x in r['query'].get('redirects', [])}
        SCENES.write_text(json.dumps({back.get(p['title'], p['title']): p['pageimage'] for p in r['query']['pages'] if p.get('pageimage')}, ensure_ascii=False))
    return json.loads(SCENES.read_text()) if SCENES.exists() else {}


def main():
    geo, add = cities()
    old = {c[0] for c in json.loads((ROOT / 'client/preview/data.json').read_text())['cities']}
    loved, _ = popular(geo + add)
    top = {str(c[0]) for c in loved}
    rows = [c for c in geo if str(c[0]) in old | top or c[7] or c[6] >= least(c[3]) * 1000] + add
    world = overture()
    by_wd, near = {}, {}
    for w in world:
        by_wd.setdefault(w[0], w)
        near.setdefault((w[1], round(w[2]), round(w[3])), []).append(w)
    print('городов', len(rows), 'в Overture', len(world), flush=True)

    def match(c):
        """Верный номер подтверждают координаты, иначе ищем то же название рядом."""
        w = by_wd.get(c[9])
        if c[9] in SURE:
            return w
        if w and w[5] == 'locality' and km((c[4], c[5]), (w[2], w[3])) < 30:
            return w
        best = [w for i in (-1, 0, 1) for j in (-1, 0, 1) for w in near.get((c[3], round(c[4]) + i, round(c[5]) + j), []) if km((c[4], c[5]), (w[2], w[3])) < 25 and norm(c[1]) and norm(c[1]) in {norm(w[6]), norm(w[7].get('en', ''))}]
        best += [w] if w and km((c[4], c[5]), (w[2], w[3])) < 30 else []
        return min(best, key=lambda w: (w[5] != 'locality', w[0] != c[9], -w[4]), default=None)

    hit = {c[0]: match(c) for c in rows}
    wd = lambda c: hit[c[0]][0] if hit[c[0]] else c[9]
    have = store()
    # Сначала города, куда ездят, потом с аэропортом, потом крупные
    order = sorted(rows, key=lambda c: (str(c[0]) not in top, not c[7], -c[6]))
    todo = [i for i in dict.fromkeys(wd(c) for c in order) if i and i not in have][:int(os.environ.get('LIMIT', '100000'))]
    if os.environ.get('ONLY') != 'file':
        for i in range(0, len(todo), 50):
            have |= entities(todo[i:i + 50]); STORE.write_text(json.dumps(have, ensure_ascii=False))
            print('викиданные', i + 50, 'из', len(todo), flush=True)
    # У популярного города нет подходящего снимка в Викиданных: берём снимок из статьи
    if os.environ.get('ONLY') != 'file':
        bare = {have[wd(c)]['wiki']: wd(c) for c in rows if str(c[0]) in top and have.get(wd(c)) and have[wd(c)].get('wiki') and all(BAD.search(p) for p in have[wd(c)]['photos'])}
        for i in range(0, len(bare), 50):
            r = api('en.wikipedia.org', action='query', prop='pageimages', piprop='name', pilimit='50', titles='|'.join(list(bare)[i:i + 50]))
            for p in r['query']['pages']:
                if p.get('pageimage') and p['title'] in bare:
                    have[bare[p['title']]]['photos'].append(p['pageimage'].replace('_', ' '))
        STORE.write_text(json.dumps(have, ensure_ascii=False))
    ok = lambda c, e: bool(e and e['at'] and km((c[4], c[5]), e['at']) < 45)
    out, taken, view = [], set(), scenes()
    for c in rows:
        e = have.get(wd(c)); e = e if ok(c, e) else None
        q = wd(c) if e or hit[c[0]] else ''
        if q and q in taken and str(c[0]) not in old | top:
            continue
        taken.add(q)
        l = {**(hit[c[0]][7] if hit[c[0]] else {}), **(e['labels'] if e else {})}
        photos = e['photos'] if e else []
        photo = next((p for p in photos if not BAD.search(p) and not COLLAGE.search(p)), None) or next((p for p in photos if not BAD.search(p)), '')
        if str(c[0]) in top and view.get(LANDMARK.get(c[1])) and not BAD.search(view[LANDMARK[c[1]]].replace('_', ' ')):
            photo = view[LANDMARK[c[1]]]
        en, ru = c[1], c[2] or l.get('ru') or c[1]
        out.append([str(c[0]), c[3], c[4], c[5], c[7], photo.replace(' ', '_'), q, c[6], en, ru] + ['' if (l.get(k) or en) == en else l[k] for k in LANGS[2:]])
    file = ROOT / 'ios/Resources/cities.json'
    known = {x[0] for x in out}
    file.write_text(json.dumps(dict(langs=['en', 'ru'] + LANGS[2:], popular=[str(c[0]) for c in loved if str(c[0]) in known], cities=out), ensure_ascii=False, separators=(',', ':')))
    print('готово', len(out), 'с фото', sum(bool(x[5]) for x in out), 'с номером', sum(bool(x[6]) for x in out), 'без русского', sum(x[8] == x[9] for x in out), 'стран', len({x[1] for x in out}), file.stat().st_size // 1024, 'КБ')
    print('популярные без фото', [x[8] for x in out if x[0] in top and not x[5]])


main()
