/* Прогон собранной страницы в headless Chrome: ошибки консоли, клики по 3D, скриншоты.
   Запуск: node tools/ui_test.js */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'tools', 'shots');
const PAGE = 'file:///' + path.join(ROOT, 'battery_builder.html').replace(/\\/g, '/');
const PORT = 9333;
const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find(p => fs.existsSync(p));

const sleep = ms => new Promise(r => setTimeout(r, ms));

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.wait = new Map(); this.events = []; this.errors = []; }
  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
    const c = new CDP(ws);
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && c.wait.has(m.id)) { const { ok, bad } = c.wait.get(m.id); c.wait.delete(m.id); m.error ? bad(new Error(m.error.message)) : ok(m.result); }
      else if (m.method) {
        c.events.push(m);
        if (m.method === 'Runtime.exceptionThrown') {
          const e = m.params.exceptionDetails;
          c.errors.push((e.exception && e.exception.description) || e.text || 'исключение');
        }
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
          c.errors.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
      }
    };
    return c;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((ok, bad) => { this.wait.set(id, { ok, bad }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  async waitFor(expr, ms = 20000, label = expr) {
    const t0 = Date.now();
    for (;;) {
      let v;
      try { v = await this.eval(expr); } catch (e) { v = false; }
      if (v) return v;
      if (Date.now() - t0 > ms) throw new Error('не дождался: ' + label);
      await sleep(120);
    }
  }
  async shot(name) {
    // движение мыши заставляет композитор отдать свежий кадр с WebGL-канвы
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3, button: 'none' });
    await sleep(250);
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
    console.log('  скриншот tools/shots/' + name + '.png');
  }
  async click(x, y, button = 'left') {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await this.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : button, clickCount: 1 });
  }
}

async function main() {
  if (!CHROME) throw new Error('не найден Chrome или Edge');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-chrome-'));
  const args = ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars',
    '--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--window-size=1560,980', PAGE];
  const chrome = spawn(CHROME, args, { stdio: 'ignore' });
  try {
    let list = null;
    for (let i = 0; i < 60 && !list; i++) {
      await sleep(300);
      try {
        const j = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        list = j.find(t => t.type === 'page' && t.url.startsWith('file:'));
      } catch (e) { /* ещё не поднялся */ }
    }
    if (!list) throw new Error('Chrome не отдал список вкладок');
    const cdp = await CDP.open(list.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1560, height: 980, deviceScaleFactor: 1, mobile: false });
    await cdp.waitFor('document.readyState === "complete"');

    const fails = [];
    const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg); if (!cond) fails.push(msg); };

    // 1. страница собралась
    await cdp.waitFor('document.getElementById("stats").rows.length > 5', 15000, 'таблица статистики');
    ok(true, 'страница загрузилась, статистика посчиталась');
    ok(await cdp.eval('document.querySelectorAll("#stats tr").length') > 8, 'строки статистики на месте');
    ok(await cdp.eval('document.getElementById("c_cuts") !== null'), 'поля корпуса на месте');
    ok(await cdp.eval('typeof __bb === "object"'), 'отладочный крюк доступен');
    console.log('  WebGL: ' + (await cdp.eval('!document.getElementById("gl").hidden') ? 'есть' : 'нет, рисуем на 2D'));

    // 1b. умная расстановка: максимум параллельных контактов
    await cdp.eval('document.querySelector("#smart").click()');
    await cdp.waitFor('/Параллельные контакты/.test(document.getElementById("msg").textContent)', 90000, 'умная расстановка');
    const smartMsg = await cdp.eval('document.getElementById("msg").textContent');
    console.log('  ' + smartMsg);
    ok(/Параллельные контакты/.test(smartMsg), 'умная расстановка доложила о параллельных контактах');
    const m = smartMsg.match(/Параллельные контакты: (\d+)\/(\d+)/);
    if (m) {
      const got = +m[1], max = +m[2];
      ok(got / max >= 0.8, `плотность параллельных контактов ${got}/${max} (${(100 * got / max).toFixed(0)} %)`);
    } else ok(false, 'не распознаны числа параллельных контактов');

    // 2. вид «Корпус» и построение
    await cdp.eval('document.querySelector("[data-view=case]").click()');
    await cdp.waitFor('/Корпус готов|Ошибка/.test(document.getElementById("msg").textContent)', 30000, 'построение корпуса');
    const built = await cdp.eval('document.getElementById("msg").textContent');
    console.log('  ' + built);
    ok(/Корпус готов/.test(built), 'корпус построен');
    await sleep(400);
    await cdp.shot('01-case-hailong');
    const warn = await cdp.eval('document.getElementById("warn").textContent');
    ok(!/Профиль со сужением не построился/.test(warn), 'профиль со сужением построился');

    const rect = await cdp.eval('JSON.stringify(document.getElementById("cv").getBoundingClientRect())');
    const R = JSON.parse(rect);
    const cx = R.x + R.width / 2, cy = R.y + R.height / 2;
    // ищем точку на стенке тем же подбором луча, что и в программе
    const scanSide = (avoidU) => cdp.eval(`(() => {
      const w = document.getElementById('wrap').clientWidth, h = document.getElementById('wrap').clientHeight;
      for (let iy = 2; iy < 10; iy++) for (let ix = 1; ix < 10; ix++) {
        const p = __bb.pick(w * ix / 10, h * iy / 10);
        if (!p || p.face !== 'side') continue;
        const L = __bb.case.info.sides.find(s => s.i === p.edge).L;
        if (p.u > 40 && p.u < L - 40 && p.v > 20 && p.v < ${'80'} && Math.abs(p.u - ${avoidU}) > 30)
          return { x: w * ix / 10, y: h * iy / 10, edge: p.edge, u: p.u, v: p.v, L };
      }
      return null;
    })()`);
    const sidePoint = await scanSide(-999);
    ok(!!sidePoint, 'луч находит стенку: ' + JSON.stringify(sidePoint));

    // 3. клик по стенке с инструментом «Вырез»
    const closeMenu = () => cdp.eval(`(() => { const b = [...document.querySelectorAll('#pickBody button')].pop(); if (b) b.click(); })()`);
    await cdp.eval('document.querySelector("[data-casetool=cut]").click()');
    let wall = null;
    if (sidePoint) {
      await cdp.click(R.x + sidePoint.x, R.y + sidePoint.y);
      await sleep(250);
      if (!(await cdp.eval('document.getElementById("pick").hidden'))) {
        wall = { title: await cdp.eval('document.getElementById("pickTitle").textContent') };
      }
    }
    ok(!!wall, 'клик по стенке открыл меню вырезов');
    if (wall) {
      console.log('  ' + wall.title);
      const count = await cdp.eval('document.querySelectorAll("#pickBody button").length');
      ok(count >= 10, `готовых разъёмов в меню: ${count - 1}`);
      await cdp.shot('02-pick-menu');
      await cdp.eval(`[...document.querySelectorAll('#pickBody button')].find(b => b.textContent.startsWith('XT60')).click()`);
      await cdp.waitFor('/Корпус готов|Ошибка/.test(document.getElementById("msg").textContent)', 30000, 'перестроение с вырезом');
      const cuts = await cdp.eval('document.getElementById("c_cuts").value');
      console.log('  вырезы: ' + JSON.stringify(cuts));
      ok(/side \d+ \d+ \d+ xt60/.test(cuts), 'вырез XT60 записан строкой');
      ok((await cdp.eval('document.querySelectorAll("#cutList div").length')) >= 1, 'вырез появился в списке');
      ok(/Корпус готов/.test(await cdp.eval('document.getElementById("msg").textContent')), 'корпус перестроился');
    }

    // 4. ушко — ставится сразу по клику, берём другое место на стенке
    await cdp.eval('document.querySelector("[data-casetool=ear]").click()');
    const earPoint = sidePoint ? await scanSide(sidePoint.u) : null;
    ok(!!earPoint, 'нашлось второе место на стенке');
    if (earPoint) {
      await cdp.click(R.x + earPoint.x, R.y + earPoint.y);
      await sleep(1800);
      const ears = await cdp.eval('document.getElementById("c_ears").value');
      ok(/\d+ \d+/.test(ears), 'ушко записано: ' + JSON.stringify(ears));
      ok((await cdp.eval('document.querySelectorAll("#cutList div").length')) >= 2, 'ушко появилось в списке');
    }

    // 5. метки на корпусе
    await cdp.eval('document.querySelector("[data-casetool=view]").click()');
    await sleep(300);
    await cdp.shot('03-case-marks');

    // 5b. вид спереди: наклонная крышка
    await cdp.eval('__bb.rot.a=0; __bb.rot.b=1.52; __bb.render();');
    await sleep(300);
    await cdp.shot('06-front-tilt');

    // 6. деление под стол: маленький стол и треугольник рамы
    await cdp.eval(`(() => {
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = !!v; else e.value = v; e.dispatchEvent(new Event('input', {bubbles:true})); };
      set('shape', 'tri'); set('tb', 450); set('th', 300); set('ta', 380);
      set('c_bedOn', true); set('bx', 180); set('by', 180); set('c_taper', 1.4); set('c_tilt', 22);
      __bb.rot.a = -2.35; __bb.rot.b = 1.02; __bb.render();
    })()`);
    await cdp.eval('document.getElementById("cBuild").click()');
    await cdp.waitFor('/Корпус готов|Ошибка/.test(document.getElementById("msg").textContent)', 40000, 'построение треугольника');
    await sleep(500);
    const msg = await cdp.eval('document.getElementById("msg").textContent');
    console.log('  ' + msg);
    console.log('  вырезы: ' + JSON.stringify(await cdp.eval('document.getElementById("c_cuts").value')) +
      ' ушки: ' + JSON.stringify(await cdp.eval('document.getElementById("c_ears").value')));
    ok(/Корпус готов/.test(msg), 'треугольный корпус построен');
    const parts = +(msg.match(/Частей для печати: (\d+)/) || [0, 0])[1];
    ok(parts > 2, 'корпус поделён на части: ' + parts);
    await cdp.shot('04-triangle-bed');

    // 7. BMS на банках со стойками
    await cdp.eval(`(() => {
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = !!v; else e.value = v; e.dispatchEvent(new Event('input', {bubbles:true})); };
      set('bmsPos', 'top'); set('bmsStand', 6); set('c_bmsMount', true); set('shape', 'rect');
      set('c_explode', true);
    })()`);
    await cdp.eval('document.getElementById("cBuild").click()');
    await cdp.waitFor('/Корпус готов|Ошибка/.test(document.getElementById("msg").textContent)', 40000, 'построение с BMS');
    await sleep(400);
    const warn2 = await cdp.eval('document.getElementById("warn").textContent');
    ok(/стойк/i.test(warn2), 'в предупреждениях описаны стойки BMS');
    ok(!/Стойка BMS попадает на банку/.test(warn2), 'стойки сверху не пересекаются с банками');
    await cdp.shot('05-bms');

    ok(cdp.errors.length === 0, 'без ошибок JS' + (cdp.errors.length ? ': ' + cdp.errors.join(' | ') : ''));
    console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nвсё в порядке');
    if (fails.length) process.exitCode = 1;
  } finally {
    chrome.kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* профиль мог не создаться */ }
  }
}

main().catch(e => { console.error(e); process.exit(1); });
