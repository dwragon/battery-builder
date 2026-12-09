/* Загрузка того же окружения, что в собранной странице: clipper, earcut и manifold. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
global.self = global; // библиотеки вешают себя на self, как в браузере

function loadLibs() {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'vendor/libs.js'), 'utf8'), { filename: 'libs.js' });
  if (!global.ClipperLib) throw new Error('нет ClipperLib');
  if (!global.earcut) throw new Error('нет earcut');
}

async function loadManifold() {
  // загрузчик собран для страницы: в node он тянет node:module динамическим import,
  // а путь createRequire зашит заглушкой — подменяем только в тестах
  const gluePath = path.join(ROOT, 'vendor/manifold.js').replace(/\\/g, '/');
  const glue = fs.readFileSync(path.join(ROOT, 'vendor/manifold.js'), 'utf8')
    .replace('createRequire("file:///m/manifold.js")', `createRequire(${JSON.stringify(gluePath)})`)
    .replaceAll('"file:///m/manifold.js"', JSON.stringify('file:///' + gluePath.replace(/^\/?/, '')));
  vm.runInThisContext(glue, {
    filename: 'manifold.js',
    importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
  });
  const b64 = fs.readFileSync(path.join(ROOT, 'vendor/manifold.wasm.b64'), 'utf8').trim();
  const m = await global.window.ManifoldModule({ wasmBinary: Uint8Array.from(Buffer.from(b64, 'base64')) });
  m.setup();
  return m;
}

async function loadAll() {
  loadLibs();
  const M = await loadManifold();
  const Enclosure = require(path.join(ROOT, 'case.js'));
  return { M, Enclosure, Geom: require(path.join(ROOT, 'geom.js')) };
}

module.exports = { ROOT, loadLibs, loadManifold, loadAll };
