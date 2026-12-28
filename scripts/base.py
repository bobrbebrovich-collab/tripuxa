"""Общий список городов: база проекта (geo.json) и крупные города GeoNames (CC BY 4.0), которых в ней нет.

  pip install geonamescache && python3 scripts/base.py   → scripts/popular.json: куда ездят чаще всего
"""
import json, math, re, unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CIS = {'RU', 'BY', 'KZ', 'UZ', 'KG', 'AM', 'GE', 'AZ', 'TJ', 'MD', 'UA', 'TM'}
EUROPE = {'FR', 'DE', 'IT', 'ES', 'PT', 'CH', 'AT', 'CZ', 'BE', 'NL', 'PL', 'HU', 'SK', 'GB', 'IE', 'DK', 'SE', 'NO', 'FI', 'HR', 'SI', 'GR', 'RO', 'BG', 'RS', 'ME', 'BA', 'AL', 'MK', 'EE', 'LV', 'LT', 'LU', 'CY', 'MT', 'IS'}
CROWDED = {'CN', 'NG', 'IN', 'BR', 'MX', 'PH', 'ID', 'PK', 'BD', 'CD', 'IR', 'JP', 'VN', 'ZA', 'AO', 'MM'}


def km(a, b):
    r = math.pi / 180
    h = math.sin((b[0] - a[0]) * r / 2) ** 2 + math.cos(a[0] * r) * math.cos(b[0] * r) * math.sin((b[1] - a[1]) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(min(1, h)))


def norm(s):
    return re.sub(r'[^a-z]+', ' ', unicodedata.normalize('NFD', s.lower().replace('ı', 'i').replace('ø', 'o').replace('ł', 'l')).encode('ascii', 'ignore').decode()).strip()


# В исходной базе город записан под именем района
RENAME = {('TR', 'Ortahisar'): ('Trabzon', 'Трабзон', 'Q45301'), ('SE', 'Göteborgs stad'): ('Gothenburg', 'Гётеборг', 'Q25287'), ('CO', 'Bogotá D.C.'): ('Bogotá', 'Богота', 'Q2841'), ('US', 'Washington D.C.'): ('Washington', 'Вашингтон', 'Q61'),
          ('KW', 'Al Aḩmadī'): ('Kuwait City', 'Эль-Кувейт', 'Q35178'), ('RU', 'Suzdal’'): ('Suzdal', 'Суздаль', 'Q15757'), ('BY', "Homyel'"): ('Gomel', 'Гомель', 'Q2678'), ('NP', 'Kathmandu'): ('Kathmandu', 'Катманду', 'Q3037'),
          ('PH', 'Cebu City'): ('Cebu City', 'Себу', 'Q1467'), ('ES', 'Palma'): ('Palma de Mallorca', 'Пальма', 'Q8826')}
MOVE = {'Q35178': (29.3759, 47.9774)}
DROP = {('IN', 'Pune Division'), ('NG', 'Abuja Municipal')}  # области, а не города


def missing(geo):
    """Строки того же вида, что в geo.json. Номер с буквой g: это номер GeoNames."""
    from geonamescache import GeonamesCache
    grid, add = defaultdict(list), []
    put = lambda c: grid[(int(c[4] // 1), int(c[5] // 1))].append(c)
    around = lambda la, lo: [c for i in (-1, 0, 1) for j in (-1, 0, 1) for c in grid[(int(la // 1) + i, int(lo // 1) + j)]]
    for c in geo:
        put(c)
    for g in sorted(GeonamesCache(min_city_population=15000).get_cities().values(), key=lambda g: -g['population']):
        la, lo, pop, cc = g['latitude'], g['longitude'], g['population'], g['countrycode']
        if pop < (150_000 if cc in CROWDED else 15_000 if cc in CIS | EUROPE or cc in ('TR', 'MA', 'TH', 'EG') else 40_000):
            continue
        near, names = around(la, lo), {norm(g['name']), *map(norm, g['alternatenames'])} - {''}
        if any(km((la, lo), (c[4], c[5])) < 30 and norm(c[1]) in names for c in near):
            continue
        # Районы больших городов и вторые названия того же места
        if any((d := km((la, lo), (c[4], c[5]))) < 8 and c[6] > pop * 0.5 or d < 25 and c[6] > pop * 2.5 for c in near):
            continue
        row = [f"g{g['geonameid']}", g['name'], '', cc, round(la, 4), round(lo, 4), pop, '', g['timezone'], '']
        # Код аэропорта переходит от пригорода к самому городу
        held = sorted((c for c in near if c[7] and c[3] == cc and c[6] < pop and km((la, lo), (c[4], c[5])) < 50), key=lambda c: -c[6])
        if held:
            row[7], held[0][7] = held[0][7], ''
        put(row); add.append(row)
    return add


def cities():
    geo = json.loads((ROOT / 'server/data/geo.json').read_text())
    for c in geo['cities']:
        if (c[3], c[1]) in RENAME:
            c[1], c[2], c[9] = RENAME[(c[3], c[1])]
            c[4], c[5] = MOVE.get(c[9], (c[4], c[5]))
    geo['cities'] = [c for c in geo['cities'] if (c[3], c[1]) not in DROP]
    add = missing(geo['cities'])
    rows = geo['cities'] + add
    # Аэропорты, которые не достались никому, но стоят рядом с новым городом
    taken = {c[7] for c in rows}
    for a in sorted(geo['airports'], key=lambda a: -a[6]):
        if a[0] in taken or a[6] < 2:
            continue
        c = max((c for c in add if not c[7] and c[3] == a[2] and km((a[3], a[4]), (c[4], c[5])) < 45), key=lambda c: c[6], default=None)
        if c:
            c[7] = a[0]; taken.add(a[0])
    # Код записан за пригородом, где стоит аэропорт, а ищут его по самому городу
    code = {c[7]: c for c in rows if c[7]}
    for c in popular(rows)[0]:
        own = {'Kolkata': 'CCU', 'Shenzhen': 'SZX', 'Gothenburg': 'GOT'}.get(c[1])
        if own and own in code and code[own] is not c:
            code[own][7] = ''; c[7] = own
        if not c[7]:
            held = sorted((h for h in rows if h[7] and h[3] == c[3] and h[6] < c[6] * 0.7 and km((c[4], c[5]), (h[4], h[5])) < 50), key=lambda h: km((c[4], c[5]), (h[4], h[5])))
            if held:
                c[7], held[0][7] = held[0][7], ''
    return geo['cities'], add


def popular(rows):
    by = defaultdict(list)
    for c in rows:
        by[(c[3], norm(c[1]))].append(c)
    out, lost = [], []
    for line in (ROOT / 'scripts/popular.txt').read_text().splitlines():
        cc, names = line.split(' ', 1)
        for name in names.split(', '):
            hit = max(by.get((cc, norm(name)), []), key=lambda c: (bool(c[7]), c[6]), default=None)
            (out if hit else lost).append(hit or f'{cc} {name}')
    # Сначала города из первых строк, без повторов
    return list({c[0]: c for c in out}.values()), lost


if __name__ == '__main__':
    old, add = cities()
    list_, lost = popular(old + add)
    (ROOT / 'scripts/popular.json').write_text(json.dumps([dict(slug=str(c[0]), en=c[1], cc=c[3], lat=c[4], lon=c[5], own=[]) for c in list_], ensure_ascii=False, indent=0))
    print('добавлено', len(add), 'с аэропортом', sum(bool(c[7]) for c in add), 'популярных', len(list_), 'не нашлись', lost)
    print([(c[1], c[3], c[7], c[6] // 1000) for c in add[:60]])
    print('без кода из популярных', [c[1] for c in list_ if not c[7]])
