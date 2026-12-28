"""Собирает из ios/Sources все строки интерфейса: английский текст служит ключом перевода, вставки становятся {0}, {1}."""
import re, sys, json
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent

def literal(s, i):
    """Строка Swift с позиции кавычки: ключ и место после неё."""
    out, n, i = '', 0, i + 1
    while s[i] != '"':
        if s[i] == '\\':
            if s[i + 1] == '(':
                d, i = 1, i + 2
                while d:
                    if s[i] == '"': _, i = literal(s, i); continue
                    d += (s[i] == '(') - (s[i] == ')'); i += 1
                out += '{%d}' % n; n += 1; continue
            out += {'n': '\n', '"': '"', '\\': '\\', 't': '\t'}.get(s[i + 1], s[i + 1]); i += 2; continue
        out += s[i]; i += 1
    return out, i + 1

def args(s, i):
    """Аргументы вызова: для каждого список строк верхнего уровня."""
    d, out, cur = 1, [], []
    while d:
        c = s[i]
        if c == '"': t, i = literal(s, i); cur.append(t); continue
        if c == ',' and d == 1: out.append(cur); cur = []
        d += (c in '([{') - (c in ')]}'); i += 1
    return out + [cur], i

def main():
    keys, plurals = {}, {}
    for f in sorted((ROOT / 'ios/Sources').glob('*.swift')):
        if f.name == 'Tour.swift': continue
        s = f.read_text()
        for m in re.finditer(r'(?<![\w.])(tr|plural)\(', s):
            if s[max(0, m.start() - 5):m.start()] == 'func ': continue
            a, _ = args(s, m.end())
            if m[1] == 'tr' and len(a) == 2:
                ru, en = a
                for k, e in enumerate(en): keys.setdefault(e, ru[k] if k < len(ru) else '')
            elif m[1] == 'plural' and len(a) == 6 and a[5]: plurals[a[5][0]] = [a[4][0], a[1][0], a[2][0], a[3][0]]
        for m in re.finditer(r'\("([^"\\]+)", "([^"\\]+)"\)', s):
            if re.search('[а-яё]', m[1], re.I) and not re.search('[а-яё]', m[2], re.I): keys.setdefault(m[2], m[1])
    for d in json.loads((ROOT / 'client/preview/data.json').read_text())['destinations']: keys.setdefault(d['line']['en'], d['line']['ru'])
    return keys, plurals

if __name__ == '__main__':
    k, p = main()
    print(len(k), sum(map(len, k)), len(p)); print(json.dumps(p, ensure_ascii=False))
    if len(sys.argv) > 1: Path(sys.argv[1]).write_text('\n'.join(f'{e!r}\t{r!r}' for e, r in k.items()))
