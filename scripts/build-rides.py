"""Настоящие рейсы автобусов и поездов из открытых расписаний перевозчиков (GTFS).
Для каждого города отправления пишет файл <id города>.json: куда, во сколько, сколько ехать, кто везёт и по каким дням.
Цен в открытых данных нет, поэтому и здесь их нет. Запуск: python3 scripts/build-rides.py <куда> [источник ...]"""
import csv, datetime as dt, io, json, math, os, re, subprocess, sys, zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.environ.get('RIDES_CACHE', os.path.join(ROOT, '.geo-cache', 'rides'))
UA = os.environ.get('UPSTREAM_USER_AGENT', 'travel-app-dev/0.1 (testing)')
MDB = 'https://files.mobilitydatabase.org/{}/latest.zip'
DAYS = 120
FAR = 35  # ближе это уже городской транспорт
# Название источника: адрес и, если нужно, единственные перевозчики, которых берём
FEEDS = {
    'flixbus': 'https://gtfs.gis.flix.tech/gtfs_generic_eu.zip', 'flixbus-tr': 'mdb-2922', 'flixbus-gb': 'mdb-2900', 'blablacar': 'tdg-52605',
    'estonia': 'mdb-3235', 'czech-bus': 'mdb-2904', 'cyprus': 'mdb-1917',
    'sncf': 'tdg-83582', 'eurostar': 'tdg-82199', 'renfe': 'tdg-82386', 'germany': 'mdb-768', 'belgium': 'mdb-1859', 'portugal': 'mdb-2057', 'poland': 'mdb-3191',
    'romania': 'mdb-3236', 'georgia': 'mdb-3108', 'lithuania': 'mdb-2991', 'latvia': 'mdb-3385', 'serbia': 'mdb-2927', 'croatia': 'mdb-3043', 'amtrak': 'mdb-11', 'viarail': 'mdb-735', 'britain': 'mdb-3716',
}
# Часовой пояс остановки, если перевозчик его не указал. Только страны с одним поясом
ZONE = {'GB': 'Europe/London', 'IE': 'Europe/Dublin', 'PT': 'Europe/Lisbon', 'FR': 'Europe/Paris', 'BE': 'Europe/Brussels', 'NL': 'Europe/Amsterdam', 'DE': 'Europe/Berlin', 'LU': 'Europe/Luxembourg', 'CH': 'Europe/Zurich', 'AT': 'Europe/Vienna', 'IT': 'Europe/Rome', 'ES': 'Europe/Madrid', 'CZ': 'Europe/Prague', 'SK': 'Europe/Bratislava', 'PL': 'Europe/Warsaw', 'HU': 'Europe/Budapest', 'SI': 'Europe/Ljubljana', 'HR': 'Europe/Zagreb', 'RS': 'Europe/Belgrade', 'BA': 'Europe/Sarajevo', 'ME': 'Europe/Podgorica', 'MK': 'Europe/Skopje', 'AL': 'Europe/Tirane', 'RO': 'Europe/Bucharest', 'BG': 'Europe/Sofia', 'GR': 'Europe/Athens', 'MD': 'Europe/Chisinau', 'UA': 'Europe/Kyiv', 'LT': 'Europe/Vilnius', 'LV': 'Europe/Riga', 'EE': 'Europe/Tallinn', 'FI': 'Europe/Helsinki', 'SE': 'Europe/Stockholm', 'NO': 'Europe/Oslo', 'DK': 'Europe/Copenhagen', 'TR': 'Europe/Istanbul', 'GE': 'Asia/Tbilisi', 'CY': 'Asia/Nicosia'}

def km(a, b, c, d):
    r = math.pi / 180; h = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))

class Cities:
    """Город остановки: крупный город забирает и вокзалы на окраине, маленький только свои."""
    def __init__(self):
        base = json.load(open(os.path.join(ROOT, 'ios/Resources/cities.json'))); self.grid = defaultdict(list)
        own = json.load(open(os.path.join(ROOT, 'client/preview/data.json'))) if os.path.exists(os.path.join(ROOT, 'client/preview/data.json')) else {}
        own = [(p['id'], p['cc'], p['lat'], p['lon'], p.get('pop') or 100_000) for p in (d['place'] for d in own.get('destinations', []))]
        # Главные города есть и в общей базе: двойник остановок не получает
        twin = lambda c: any(c[1] == o[1] and (c[7] or 0) > o[4] / 3 and km(c[2], c[3], o[2], o[3]) < 12 for o in own)
        rows = own + [(c[0], c[1], c[2], c[3], c[7] or 0) for c in base['cities'] if not twin(c)]
        for id, cc, lat, lon, pop in rows: self.grid[int(lat * 2), int(lon * 2)].append((id, cc, lat, lon, 4 + math.sqrt(pop) / 60))
        self.at = {id: (lat, lon) for id, _, lat, lon, _ in rows}
    def near(self, lat, lon):
        best = None
        for i in range(-2, 3):
            for j in range(-2, 3):
                for id, cc, a, b, r in self.grid.get((int(lat * 2) + i, int(lon * 2) + j), ()):
                    d = km(lat, lon, a, b) / r
                    if d <= 1 and (best is None or d < best[0]): best = (d, id, cc)
        return best and best[1:]

def get(name):
    url = FEEDS[name]; url = url if url.startswith('http') else MDB.format(url); path = os.path.join(CACHE, name + '.zip')
    if not os.path.exists(path) or dt.datetime.now().timestamp() - os.path.getmtime(path) > 40 * 3600:
        os.makedirs(CACHE, exist_ok=True)
        r = subprocess.run(['curl', '-sfL', '-A', UA, '--retry', '3', '-m', '600', '-o', path + '.part', url]); 
        if r.returncode or not zipfile.is_zipfile(path + '.part'): return None
        os.replace(path + '.part', path)
    return path

def date(t):
    """Дата ГГГГММДД. В некоторых расписаниях встречаются 00 и 99999999."""
    try: return dt.date(int(t[:4]), int(t[4:6]), int(t[6:8]))
    except ValueError: return None

def brand(n):
    """Имя перевозчика так, как его знают люди."""
    n = re.sub(r'-(eu|tr|gb)$', '', n.strip())
    return {'SNCF VOYAGEURS': 'SNCF', 'RENFE OPERADORA': 'Renfe', 'RENFE VIAJEROS': 'Renfe', 'DB Fernverkehr AG': 'Deutsche Bahn', 'OCEdefault': 'SNCF', 'EUROSTAR': 'Eurostar', 'Amtrak Chartered Vehicle': 'Amtrak', 'Flixtrain': 'FlixTrain', 'Dänische Staatsbahnen': 'DSB', 'MAV': 'MÁV', 'HZZP': 'HŽ', 'HŽ Putnicki prijevoz': 'HŽ', 'Ceske Drahy': 'České dráhy', 'LEO Express': 'Leo Express', 'Nederlandse Spoorwegen': 'NS', 'BahnTouristikExpress': 'BTE', '800640 SÜWEX': 'SÜWEX', 'AS Lux Express Estonia': 'Lux Express', 'ELRON': 'Elron'}.get(n, n)

# Немецкое расписание ставит всем поездам адрес bahn.de. У этих перевозчиков билеты продаются на своём сайте
SITE = {'SNCF': 'https://www.sncf-connect.com', 'Eurostar': 'https://www.eurostar.com', 'ÖBB': 'https://www.oebb.at', 'WESTbahn': 'https://westbahn.at', 'SBB': 'https://www.sbb.ch', 'European Sleeper': 'https://www.europeansleeper.eu', 'FlixTrain': 'https://shop.flixbus.com', 'DSB': 'https://www.dsb.dk', 'NS': 'https://www.nsinternational.com', 'Leo Express': 'https://www.leoexpress.com', 'Trenitalia': 'https://www.trenitalia.com', 'České dráhy': 'https://www.cd.cz', 'ZSSK': 'https://www.zssk.sk', 'MÁV': 'https://jegy.mav.hu', 'HŽ': 'https://www.hzpp.hr'}

def sec(t):
    h, m, s = t.strip().split(':'); return int(h) * 3600 + int(m) * 60 + int(s or 0)

def read(name, start):
    """Рейсы одного источника: (откуда, куда) -> {(время, минуты, перевозчик, вид, вокзал, вокзал): дни}."""
    path = get(name)
    if not path: return name, None, None
    z, cities = zipfile.ZipFile(path), Cities(); files = {os.path.basename(n): n for n in z.namelist()}
    def rows(f):
        if f not in files: return iter(())
        r = csv.reader(io.TextIOWrapper(z.open(files[f]), 'utf-8-sig')); head = [h.strip() for h in next(r)]
        return (dict(zip(head, x)) for x in r)
    agency = {a.get('agency_id', ''): a for a in rows('agency.txt')}; first = next(iter(agency.values()))
    routes = {}
    for r in rows('routes.txt'):
        t = int(r['route_type'] or 3); kind = 'train' if t == 2 or 100 <= t < 200 else 'bus' if t == 3 or 200 <= t < 300 or 700 <= t < 800 else None
        if kind: a = agency.get(r.get('agency_id', ''), first); routes[r['route_id']] = (kind, brand(a['agency_name']), (a.get('agency_fare_url') or a.get('agency_url') or '').split('?')[0].replace('http://', 'https://'), a['agency_timezone'])
    days = defaultdict(int); full = (1 << DAYS) - 1
    for c in rows('calendar.txt'):
        a, b = date(c['start_date']) or dt.date.min, date(c['end_date']) or dt.date.max; week = [c[d] == '1' for d in ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')]
        for i in range(max(0, (a - start).days), min(DAYS, (b - start).days + 1)):
            if week[(start + dt.timedelta(i)).weekday()]: days[c['service_id']] |= 1 << i
    for c in rows('calendar_dates.txt'):
        i = date(c['date']); i = (i - start).days if i else -1
        if 0 <= i < DAYS: days[c['service_id']] = days[c['service_id']] | 1 << i if c['exception_type'] == '1' else days[c['service_id']] & ~(1 << i)
    trips = {}
    for t in rows('trips.txt'):
        if t['route_id'] in routes and days.get(t['service_id']): trips[t['trip_id']] = (routes[t['route_id']], days[t['service_id']])
    stops = {}
    for s in rows('stops.txt'):
        try: lat, lon = float(s['stop_lat']), float(s['stop_lon'])
        except (ValueError, KeyError): continue
        c = cities.near(lat, lon)
        if c: stops[s['stop_id']] = (c[0], s['stop_name'].strip(), s.get('stop_timezone') or ZONE.get(c[1]))
    legs = defaultdict(list)
    for s in rows('stop_times.txt'):
        if s['trip_id'] in trips and s['stop_id'] in stops and (s['departure_time'] or s['arrival_time']):
            legs[s['trip_id']].append((int(s['stop_sequence']), stops[s['stop_id']], sec(s['arrival_time'] or s['departure_time']), sec(s['departure_time'] or s['arrival_time']), s.get('pickup_type') == '1', s.get('drop_off_type') == '1'))
    shift = {}
    def off(zone, i):
        """Сдвиг пояса в день i, в секундах."""
        k = zone, i
        if k not in shift: d = start + dt.timedelta(i); shift[k] = int(dt.datetime(d.year, d.month, d.day, 12, tzinfo=ZoneInfo(zone)).utcoffset().total_seconds())
        return shift[k]
    out = defaultdict(lambda: defaultdict(int)); links = {}
    for id, list_ in legs.items():
        (kind, who, url, tz), mask = trips[id]; list_.sort(key=lambda x: x[0]); links[who] = url
        if km(*cities.at[list_[0][1][0]], *cities.at[list_[-1][1][0]]) < FAR and len(list_) < 3: continue
        # Дни с одинаковыми сдвигами поясов считаются вместе: переход на летнее время меняет местное время
        zones = {x[1][2] or tz for x in list_} | {tz}; parts = defaultdict(int)
        fixed = len(zones) == 1
        if fixed: parts[()] = mask
        else:
            for i in range(DAYS):
                if mask >> i & 1: parts[tuple(sorted((z, off(z, i) - off(tz, i)) for z in zones))] |= 1 << i
        for key, m in parts.items():
            add = dict(key); seen = set()
            for i, (_, (a, sa, za), _, leave, no, _) in enumerate(list_):
                if no or a in seen: continue
                seen.add(a); done = set()
                for _, (b, sb, zb), come, _, _, nob in list_[i + 1:]:
                    if nob or b == a or b in done: continue
                    done.add(b)
                    if come <= leave or km(*cities.at[a], *cities.at[b]) < FAR: continue
                    t = leave + (0 if fixed else add[za or tz]); d, t = divmod(t, 86400)
                    far = (come - leave) // 60; land = 0 if fixed else (add[zb or tz] - add[za or tz]) // 60
                    out[a, b][t // 60, far, land, who, kind, sa, sb] |= (m << d if d >= 0 else m >> -d) & full
    return name, {k: dict(v) for k, v in out.items()}, links

def main():
    dest, names = sys.argv[1], sys.argv[2:] or list(FEEDS); start = dt.datetime.now(dt.timezone.utc).date(); os.makedirs(dest, exist_ok=True)
    with ThreadPoolExecutor(4) as p: list(p.map(get, names))
    every, urls, bad = defaultdict(lambda: defaultdict(dict)), {}, []
    with ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as p:
        for name, found, links in p.map(read, names, [start] * len(names)):
            if found is None: bad.append(name); print(name, 'не скачалось'); continue
            print(f'{name}: направлений {len(found)}, рейсов {sum(map(len, found.values()))}', flush=True); urls.update({w: SITE.get(w, u) for w, u in links.items()})
            for (a, b), v in found.items(): every[a][b].update({k: m for k, m in v.items() if m})
    if len(bad) > len(names) / 3: sys.exit('слишком много источников не ответило: ' + ', '.join(bad))
    # Один рейс бывает сразу в двух расписаниях: перевозчика и соседней страны. Дни, которые уже есть, второй раз не пишем
    twins = 0
    for to in every.values():
        for v in to.values():
            taken = {}
            for key in sorted(v, key=lambda k: urls[k[3]] == 'https://www.bahn.de' and k[3] != 'Deutsche Bahn'):
                t, far, land, w = key[:4]; k = (t, land, w.lower())
                old = next((x for x in taken.get(k, ()) if abs(x[0] - far) <= 5), None)
                if old is None: taken.setdefault(k, []).append([far, v[key]]); continue
                rest = v[key] & ~old[1]; twins += rest != v[key]; old[1] |= rest; v[key] = rest
            for key in [k for k, m in v.items() if not m]: del v[key]
    print('повторов убрано', twins)
    total = 0
    for a, to in every.items():
        who, stops, masks = {}, {}, {}
        num = lambda t, x: t.setdefault(x, len(t))
        rides = {b: sorted([t, far, land, num(who, w), 1 if kind == 'train' else 0, num(stops, sa), num(stops, sb), num(masks, format(m, 'x'))] for (t, far, land, w, kind, sa, sb), m in v.items()) for b, v in to.items() if v}
        if not rides: continue
        s = json.dumps({'start': start.isoformat(), 'days': DAYS, 'who': [[w, urls[w]] for w in who], 'stops': list(stops), 'masks': list(masks), 'to': rides}, ensure_ascii=False, separators=(',', ':'))
        open(os.path.join(dest, a + '.json'), 'w').write(s); total += len(s)
    print(f'городов {len(every)}, {total >> 20} МБ, перевозчиков {len(urls)}')

if __name__ == '__main__': main()
