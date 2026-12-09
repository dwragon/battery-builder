"""Разбор собранного battery_builder.html обратно на исходники.

Нужен, когда правки делались прямо в собранном файле: скрипт вытаскивает
блоки и раскладывает их по файлам, из которых build.py собирает страницу.
"""
import os
import re
import sys

SRC = 'battery_builder.html'

# порядок блоков в собранной странице
LAYOUT = [
    ('libs', 'vendor/libs.js'),
    ('geom', 'geom.js'),
    ('gl', 'gl.js'),
    ('case', 'case.js'),
    ('manifold', 'vendor/manifold.js'),
    ('wasm', 'vendor/manifold.wasm.b64'),
    ('app', 'app.js'),
]

PLACEHOLDER = {
    'libs': '/*LIBS*/',
    'geom': '/*GEOM*/',
    'gl': '/*GL*/',
    'case': '/*CASE*/',
    'manifold': '/*MANIFOLD*/',
    'wasm': '/*WASM*/',
    'app': '/*APP*/',
}


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def write(p, text):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(text)


def main():
    html = read(SRC)
    pat = re.compile(r'<script(?P<attrs>[^>]*)>(?P<body>.*?)</script>', re.S)
    found = list(pat.finditer(html))
    if len(found) != len(LAYOUT):
        sys.exit(f'ожидалось {len(LAYOUT)} блоков, найдено {len(found)}')

    out_html, pos = [], 0
    for m, (name, path) in zip(found, LAYOUT):
        write(path, m.group('body'))
        out_html.append(html[pos:m.start()])
        attrs = m.group('attrs')
        out_html.append(f'<script{attrs}>{PLACEHOLDER[name]}</script>')
        pos = m.end()
    out_html.append(html[pos:])
    write('index.src.html', ''.join(out_html))
    for name, path in LAYOUT:
        print(f'{name:9s} -> {path}')


if __name__ == '__main__':
    main()
