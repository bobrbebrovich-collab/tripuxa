"""Готовая база мест для популярных направлений: server/data/places/<slug>.json.

Рестораны, отели, магазины: Overture Maps (CDLA Permissive 2.0). Вокзалы: Overture base (OpenStreetMap, ODbL).
Достопримечательности и природа: Википедия и Викиданные, порядок по числу языковых разделов.

  pip install pyarrow && RELEASE=2026-12-16.0 npm run places

Ответы сохраняются в .geo-cache/places, повторный запуск продолжает работу. FRESH=1 собирает заново.
"""
import json, math, os, re, subprocess, sys, time, urllib.error, urllib.parse, urllib.request
from functools import reduce
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs

ROOT = Path(__file__).resolve().parent.parent
OUT, TMP = ROOT / 'server/data/places', ROOT / '.geo-cache/places'
RELEASE, FRESH = os.environ.get('RELEASE', '2026-12-16.0'), bool(os.environ.get('FRESH'))
AGENT = os.environ.get('UPSTREAM_USER_AGENT', 'Tripuxa places builder')
OUT.mkdir(parents=True, exist_ok=True); TMP.mkdir(parents=True, exist_ok=True)
LANGS = ['ru', 'uk', 'be', 'kk', 'uz', 'tr', 'de', 'fr', 'es', 'it', 'pt', 'pl', 'ar', 'zh', 'ja', 'ko', 'hi']
# LIST=1: города из popular.json вместе с редакционными, порциями по SIZE штук, готовые пропускаются
if os.environ.get('LIST'):
    OUT = Path(os.environ['LIST']); OUT.mkdir(parents=True, exist_ok=True)
CITIES = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{ curated, destinationOf }} from '{(ROOT / 'server/geo.ts').as_uri()}'; console.log(JSON.stringify(curated.map(({{ place: p }}) => ({{ slug: p.slug, lat: p.lat, lon: p.lon, cc: p.cc, own: destinationOf(p.id)?.highlights ?? [] }}))))"]))
if os.environ.get('LIST'):
    own = CITIES
    CITIES = own + [c for c in json.loads((ROOT / 'scripts/popular.json').read_text()) if not any(o['cc'] == c['cc'] and abs(o['lat'] - c['lat']) < 0.12 and abs(o['lon'] - c['lon']) < 0.15 for o in own)]
    CITIES = [c for c in CITIES if not (OUT / f"{c['slug']}.json").exists()][:int(os.environ.get('SIZE', '25'))]
    if not CITIES:
        sys.exit(3)
PART = f"-{CITIES[0]['slug']}" if os.environ.get('LIST') else ''
# Не город, а местность: интересное разбросано на десятки километров.
WIDE = {'phuket', 'bali', 'braies', 'cinque-terre', 'melchsee-frutt'}
LOCAL = dict(IT='it', JP='ja', TH='th', FR='fr', ID='id', AE='ar', CH='de', ES='es', PT='pt', GE='ka', AM='hy', UZ='uz', TR='tr', MA='ar', GR='el', CZ='cs', RU='ru', SG='en')


def km(a, lat, lon):
    r = math.pi / 180
    h = math.sin((lat - a['lat']) * r / 2) ** 2 + math.cos(a['lat'] * r) * math.cos(lat * r) * math.sin((lon - a['lon']) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def cached(name, load):
    f = TMP / f'{name}.json'
    if f.exists() and not FRESH:
        return json.loads(f.read_text())
    value = load()
    f.write_text(json.dumps(value, ensure_ascii=False))
    return value


# --- Overture

FOOD = {'restaurant'}
KIND = {**{c: 'food' for c in FOOD}, 'cafe': 'cafe', 'coffee_shop': 'cafe', 'bar': 'bar', 'nightclub': 'bar', 'pub': 'bar', 'shopping_mall': 'shopping', 'department_store': 'shopping', 'market': 'shopping', 'farmers_market': 'shopping',
        'hotel': 'hotels', 'hostel': 'hotels', 'bed_and_breakfast': 'hotels', 'resort': 'hotels', 'inn': 'hotels', 'rental_service': 'rental', 'beach': 'nature'}
SORT = {'bed_and_breakfast': 'guest_house', 'inn': 'guest_house', 'hostel': 'hostel', 'resort': 'hotel', 'hotel': 'hotel', 'coffee_shop': 'cafe', 'market': 'marketplace', 'farmers_market': 'marketplace', 'shopping_mall': 'mall'}
RADIUS = dict(food=3, cafe=3, bar=3, shopping=7, hotels=6, rental=25, stations=12, nature=15)
LIMIT = dict(sights=130, nature=40, food=150, cafe=60, bar=50, shopping=30, hotels=170, rental=20, stations=25)


def overture(theme, kind, columns, radius, where):
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **({'proxy_options': os.environ['HTTPS_PROXY']} if os.environ.get('HTTPS_PROXY') else {}), **({'tls_ca_file_path': os.environ['SSL_CERT_FILE']} if os.environ.get('SSL_CERT_FILE') else {}))
    data = ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={kind}/', filesystem=s3, format='parquet')

    def box(c):
        dy = radius / 111; dx = dy / math.cos(math.radians(c['lat'])); x, y = pc.field('bbox', 'xmin'), pc.field('bbox', 'ymin')
        return (x > c['lon'] - dx) & (x < c['lon'] + dx) & (y > c['lat'] - dy) & (y < c['lat'] + dy)
    return data.to_table(columns=columns, filter=reduce(lambda a, b: a | b, map(box, CITIES)) & where).to_pylist()


def places():
    rows = overture('places', 'place', ['id', 'names', 'basic_category', 'taxonomy', 'confidence', 'operating_status', 'websites', 'phones', 'emails', 'brand', 'addresses', 'sources', 'bbox'], 14 if PART else 25, pc.field('basic_category').isin(list(KIND)) & (pc.field('confidence') > 0.85))
    out = []
    for r in rows:
        name, cat = (r['names'] or {}).get('primary'), r['basic_category']
        if not name or r['operating_status'] in ('permanently_closed', 'temporarily_closed'):
            continue
        main = (r['taxonomy'] or {}).get('primary') or cat
        a = (r['addresses'] or [{}])[0]
        out.append(dict(id=r['id'], name=name, cat=cat, main=main, lat=round(r['bbox']['ymin'], 6), lon=round(r['bbox']['xmin'], 6), address=a.get('freeform') or '', web=(r['websites'] or [None])[0], phone=(r['phones'] or [None])[0], mail=(r['emails'] or [None])[0],
                        brand=bool((r['brand'] or {}).get('names')), src=len({s['dataset'] for s in r['sources']} - {'Overture', 'BrightQuery'})))
    return out


def stations():
    rows = overture('base', 'infrastructure', ['id', 'names', 'class', 'wikidata', 'bbox'], 12, pc.field('class').isin(['railway_station', 'bus_station', 'ferry_terminal']))
    return [dict(id=r['id'], name=r['names']['primary'], cls=r['class'], wd=r['wikidata'], common=dict(r['names'].get('common') or []), lat=round((r['bbox']['ymin'] + r['bbox']['ymax']) / 2, 6), lon=round((r['bbox']['xmin'] + r['bbox']['xmax']) / 2, 6)) for r in rows if (r['names'] or {}).get('primary')]


def poi(c, kind, r, **more):
    return dict(id=f"ov:{r['id']}", name=r['name'], kind=kind, lat=r['lat'], lon=r['lon'], km=round(km(c, r['lat'], r['lon']), 2), address=r.get('address', ''), amenities=[], names={'ru': '', 'en': ''}, **{k: v for k, v in more.items() if v})


def pick(c, kind, rows):
    best = {}
    for r in rows:
        if KIND.get(r['cat']) != kind:
            continue
        d = km(c, r['lat'], r['lon'])
        if d > RADIUS[kind] or (kind == 'rental' and r['main'] != 'car_rental_service') or (kind == 'food' and (r['brand'] or 'fast_food' in r['main'])):
            continue
        if kind == 'hotels' and re.search(r'restaurant|ristorante|\bbar\b|\bspa\b|parking|apartment', r['name'], re.I):
            continue
        web = r['web'] if r['web'] and re.match(r'https?://[^\s]+$', r['web']) and not re.search('facebook|instagram|tripadvisor|booking\\.com', r['web']) else None
        score = 40 * r['src'] + 30 * bool(web) + 15 * bool(r['phone']) + 10 * bool(r['address']) - (12 if kind in ('food', 'cafe', 'bar') else 6 if kind == 'hotels' else 2) * d
        cuisine = [re.sub('_restaurant$', '', r['main'])] if kind == 'food' and r['main'].endswith('_restaurant') else None
        item = poi(c, kind, r, sort=SORT.get(r['cat'], 'car_rental' if kind == 'rental' else r['cat']), website=web, phone=r['phone'], email=r['mail'] if re.fullmatch(r'[^@\s]+@[^@\s]+\.\w+', r['mail'] or '') else None, cuisine=cuisine)
        item['fame'] = max(1, round(score / 2))
        key = re.sub(r'\W+', '', r['name'].lower())
        if key and (key not in best or best[key]['fame'] < item['fame']):
            best[key] = item
    return sorted(best.values(), key=lambda p: -p['fame'])[:LIMIT[kind]]


# --- Википедия и Викиданные

def api(host, **params):
    url = f'https://{host}/w/api.php?' + urllib.parse.urlencode({'format': 'json', **params})
    for i in range(15):
        try:
            time.sleep(1)
            r = json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': AGENT}), timeout=30))
            if 'error' in r or 'warnings' in r and 'query' not in r:
                raise ConnectionError(str(r.get('error') or r['warnings'])[:200])
            return r
        except urllib.error.HTTPError as e:
            wait = min(60, float(e.headers.get('retry-after') or 5))
            print(f'  {host}: {e.code}, пауза {wait:.0f} с', flush=True)
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError):
            time.sleep(min(20, 2 + i))
    raise RuntimeError(f'{host} не отвечает')


NATURE = r'beach|mountain|peak|\blake\b|waterfall|\bpark\b|garden|\bbay\b|\bcave|hill\b|island|canyon|gorge|glacier|forest|viewpoint|nature reserve|\bpass\b|lagoon|\bcape\b'
SIGHT = r'museum|gallery|church|cathedral|basilica|chapel|mosque|temple|shrine|pagoda|synagogue|monaster|convent|abbey|palace|palazzo|villa\b|castle|fort\b|fortress|citadel|square|plaza|piazza|monument|memorial|tower|bridge|\bzoo\b|aquarium|\barch\b|ruin|\bgates?\b|city gate|skyscraper|opera house|theat|market|bazaar|souk|statue|sculpture|obelisk|fountain|cemetery|mausoleum|amphitheat|\bbaths?\b|hammam|madrasa|caravanserai|archaeolog|ancient|landmark|attraction|amusement|theme park|observation|ferris|historic|cistern|necropolis|catacomb|forum\b|column|stairway|steps|street in|canal\b|quarter|observatory|library|planetarium'
SKIP = r'former|demolish|destroyed|station|school|university|college|academy|company|hotel|hospital|embassy|ministry|football|stadium|arena|newspaper|bank\b|event|battle|attack|bombing|massacre|murder|film|book|painting|order|organi[sz]ation|diocese|district|ward|neighbo|municipality|commune|human settlement|village|town\b|capital|airport|airline|language|people|train|metro|subway|railway|tram|highway|road|prison|office|headquarter|parliament|council|treaty|earthquake|disaster|accident|crash|fire\b|proposed|planned|unbuilt|collection of|proto-|orchestra|band|ballet company|festival|constituen|parish|titular|quarry|restaurant'


def geosearch(c):
    """Статьи рядом с городом, самые цитируемые первыми: один запрос вместо обхода сеткой."""
    pages, more = {}, {}
    radius = 20 if c['slug'] in WIDE else 9
    for _ in range(12):
        r = api('en.wikipedia.org', action='query', generator='search', gsrsearch=f"nearcoord:{radius}km,{c['lat']},{c['lon']}", gsrsort='incoming_links_desc', gsrlimit=500, gsrnamespace=0, prop='pageprops|coordinates|langlinkscount|description', ppprop='wikibase_item', colimit=500, **more)
        for p in r.get('query', {}).get('pages', {}).values():
            pages.setdefault(str(p['pageid']), {}).update(p)
        more = {k: v for k, v in r.get('continue', {}).items()}
        if not more or more.get('gsroffset', 0) >= 1000:
            break
    if not pages:
        raise RuntimeError(f"{c['slug']}: Википедия ничего не вернула")
    return [dict(title=p['title'], wd=p['pageprops']['wikibase_item'], lat=p['coordinates'][0]['lat'], lon=p['coordinates'][0]['lon'], n=p.get('langlinkscount', 0), text=p.get('description', '')) for p in pages.values() if p.get('pageprops') and p.get('coordinates')]


def chosen(c):
    out = []
    for p in cached(f"wiki-{c['slug']}", lambda: geosearch(c)):
        text = p['text'].lower()
        if p['n'] < 2 or re.search(SKIP, text) or not re.search(f'{NATURE}|{SIGHT}', text):
            continue
        # В описании важнее слово до «in»: «Church in Park Hill» это церковь.
        head = re.split(r'\b(in|on|of|at|near|located)\b', text)[0]
        is_nature = bool(re.search(NATURE, head)) and not re.search(SIGHT, head)
        out.append({**p, 'nature': is_nature, 'word': (re.search(f'{NATURE}|{SIGHT}', head) or re.search(f'{NATURE}|{SIGHT}', text)).group(0)})
    out.sort(key=lambda p: -p['n'])
    n = (135, 45) if c['own'] or not PART else (80, 25)
    return [p for p in out if not p['nature']][:n[0]] + [p for p in out if p['nature']][:n[1]]


def entities(ids):
    store = TMP / 'entities.json'
    have = json.loads(store.read_text()) if store.exists() and not FRESH else {}
    todo = [i for i in dict.fromkeys(ids) if i not in have]
    for i in range(0, len(todo), 50):
        r = api('www.wikidata.org', action='wbgetentities', props='claims|labels|sitelinks', languages='|'.join(sorted({'en', *LANGS, *LOCAL.values()})), ids='|'.join(todo[i:i + 50]))
        for k, e in r.get('entities', {}).items():
            claim = lambda n: next((x['mainsnak'].get('datavalue', {}).get('value') for x in e.get('claims', {}).get(n, [])), None)
            have[k] = dict(photo=claim('P18'), site=claim('P856'), gone=bool(claim('P576')), n=len(e.get('sitelinks', {})), names={l: v['value'] for l, v in e.get('labels', {}).items()})
        if i % 1000 == 0 or i + 50 >= len(todo):
            store.write_text(json.dumps(have, ensure_ascii=False))
        print(f'  викиданные {min(i + 50, len(todo))}/{len(todo)}', flush=True)
    return have


WORDS = {'church': 'church', 'cathedral': 'church', 'basilica': 'church', 'chapel': 'church', 'fort': 'fort', 'fortress': 'fort', 'citadel': 'fort', 'palazzo': 'palace', 'piazza': 'square', 'plaza': 'square', 'peak': 'peak', 'mountain': 'peak', 'hill': 'peak', 'ruin': 'ruins', 'ancient': 'ruins', 'archaeolog': 'archaeological_site', 'market': 'marketplace', 'bazaar': 'marketplace', 'souk': 'marketplace', 'theat': 'theatre', 'gate': 'city_gate', 'gates': 'city_gate'}


def famous(c, wiki):
    out = {'sights': [], 'nature': []}
    for p in chosen(c):
        e = wiki.get(p['wd'])
        if not e or e['gone']:
            continue
        kind, local = 'nature' if p['nature'] else 'sights', e['names'].get(LOCAL.get(c['cc'], 'en'))
        item = poi(c, kind, dict(id=p['wd'], name=local or p['title'], lat=round(p['lat'], 6), lon=round(p['lon'], 6)), sort=WORDS.get(p['word'], p['word']), website=e['site'], wd=p['wd'])
        item['id'] = f"wd:{p['wd']}"
        item['fame'] = 100 + e['n']
        en = re.sub(r' \(.*\)$', '', p['title'])
        item['names'] = {'ru': e['names'].get('ru', ''), 'en': en, **{l: e['names'][l] for l in LANGS[1:] if e['names'].get(l, en) != en}}
        if e['photo']:
            f = urllib.parse.quote(e['photo'].replace(' ', '_'), safe='')
            item['photo'] = f'https://commons.wikimedia.org/wiki/Special:FilePath/{f}?width=640'
            item['photoPage'] = f'https://commons.wikimedia.org/wiki/File:{f}'
        out[kind].append(item)
    # Редакционная подборка дополняет Википедию там, где статьи нет.
    for i, h in enumerate(c['own']):
        kind = 'nature' if h['kind'] == 'nature' else 'sights'
        if any(km(p, h['lat'], h['lon']) < 0.3 for v in out.values() for p in v):
            continue
        item = poi(c, kind, dict(id=h['name']['en'], name=h['name']['en'], lat=h['lat'], lon=h['lon']), sort='')
        item.update(id=f"tx:{c['slug']}:{h['name']['en']}", names=h['name'], fame=150 - i)
        out[kind].append(item)
    return {k: sorted(v, key=lambda p: -p['fame'])[:LIMIT[k]] for k, v in out.items()}


def main():
    print('Overture', flush=True)
    shops, halts = cached(f'overture-places{PART}', places), cached(f'overture-stations{PART}', stations)
    print(f'  мест {len(shops)}, вокзалов {len(halts)}', flush=True)
    for c in CITIES:
        try:
            print(f"  {c['slug']}: достопримечательностей {len(chosen(c))}", flush=True)
        except RuntimeError as e:
            # Город без статей рядом всё равно получит рестораны и отели
            if not PART: raise
            print(' ', e, flush=True); (TMP / f"wiki-{c['slug']}.json").write_text('[]')
    wiki = entities([p['wd'] for c in CITIES for p in chosen(c)])
    for c in CITIES:
        near = [r for r in shops if abs(r['lat'] - c['lat']) < 0.3]
        data = {'at': f'{RELEASE[:10]}T00:00:00.000Z', **famous(c, wiki), **{k: pick(c, k, near) for k in ('food', 'cafe', 'bar', 'shopping', 'hotels', 'rental')}}
        data['nature'] = (data['nature'] + pick(c, 'nature', near))[:LIMIT['nature']]
        halt = {}
        for r in halts:
            if km(c, r['lat'], r['lon']) <= RADIUS['stations'] and r['name'] not in halt:
                item = poi(c, 'stations', r, sort={'railway_station': 'station'}.get(r['cls'], r['cls']), wd=r['wd'])
                item['names'] = {l: r['common'].get(l, '') for l in ('ru', 'en')}
                item['fame'] = (60 if r['wd'] else 20) + len(r['common'])
                halt[r['name']] = item
        data['stations'] = sorted(halt.values(), key=lambda p: -p['fame'])[:LIMIT['stations']]
        (OUT / f"{c['slug']}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
        print(c['slug'], {k: len(v) for k, v in data.items() if k != 'at'}, flush=True)


if __name__ == '__main__':
    sys.exit(main())
