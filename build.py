"""Собирает battery_builder.html из отдельных файлов.

Страница остаётся одним файлом: библиотеки, движок manifold (js + wasm в base64)
и весь код вклеиваются в index.src.html на место меток /*ИМЯ*/.
"""
import io
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
PARTS = {
    '/*I18N*/': ['i18n_en.js', 'i18n.js'],
    '/*LIBS*/': 'vendor/libs.js',
    '/*GEOM*/': 'geom.js',
    '/*SIM*/': 'sim.js',
    '/*GL*/': 'gl.js',
    '/*CASE*/': 'case.js',
    '/*MANIFOLD*/': 'vendor/manifold.js',
    '/*WASM*/': 'vendor/manifold.wasm.b64',
    '/*APP*/': 'app.js',
}


def read(rel):
    with io.open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def main():
    html = read('index.src.html')
    for mark, rel in PARTS.items():
        if mark not in html:
            raise SystemExit('в index.src.html нет метки ' + mark)
        body = '\n'.join(read(r) for r in (rel if isinstance(rel, list) else [rel]))
        if '</script' in body:
            raise SystemExit(rel + ': содержит </script, вклеить нельзя')
        html = html.replace(mark, body)
    out = os.path.join(ROOT, 'battery_builder.html')
    with io.open(out, 'w', encoding='utf-8', newline='') as f:
        f.write(html)
    print('battery_builder.html: %.0f КБ' % (len(html.encode('utf-8')) / 1024))


if __name__ == '__main__':
    main()
