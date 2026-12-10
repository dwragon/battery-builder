/* Проверка: плату, поставленную вручную, авто-постановка не утаскивает. */
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 9356;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-'));
  const page = 'file:///' + path.join(ROOT, 'battery_builder.html').replace(/\\/g, '/');
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--hide-scrollbars', '--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--window-size=1560,980', page], { stdio: 'ignore' });
  try {
    let list = null;
    for (let i = 0; i < 60 && !list; i++) {
      await sleep(300);
      try { const j = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); list = j.find(t => t.type === 'page' && t.url.startsWith('file:')); } catch (e) {}
    }
    const ws = new WebSocket(list.webSocketDebuggerUrl);
    await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
    let id = 0; const wait = new Map(); const errs = [];
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && wait.has(m.id)) { const { ok, bad } = wait.get(m.id); wait.delete(m.id); m.error ? bad(new Error(m.error.message)) : ok(m.result); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params = {}) => new Promise((ok, bad) => { const i = ++id; wait.set(i, { ok, bad }); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
    await send('Runtime.enable'); await send('Page.enable');
    await sleep(2200);

    const set = (i, v) => ev(`(() => { const e = document.getElementById('${i}'); if (e.type === 'checkbox') e.checked = ${JSON.stringify(v)}; else e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await set('shape', 'tri'); await set('tb', 450); await set('th', 300); await set('ta', 380);
    await set('S', 20); await set('P', 4); await set('pack', 'grid'); await set('contactsToBms', true); await sleep(1500);

    const R = JSON.parse(await ev('JSON.stringify(document.getElementById("cv").getBoundingClientRect())'));
    const before = await ev('JSON.stringify({x: Math.round(__bb.s.bmsX), y: Math.round(__bb.s.bmsY)})');
    console.log('до перетаскивания:', before);

    // экранная точка центра платы
    const p0 = JSON.parse(await ev(`JSON.stringify((()=>{const s=__bb.s,tf=__bb.tf;return {x:tf.X(s.bmsX+s.bl/2),y:tf.Y(s.bmsY+(s.bt||70)/2)};})())`));
    // куда тащим: середина треугольника
    const p1 = { x: R.width / 2 - 40, y: R.height / 2 + 40 };
    const s0 = { x: R.x + p0.x, y: R.y + p0.y }, s1 = { x: R.x + p1.x, y: R.y + p1.y };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: s0.x, y: s0.y, button: 'none' });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: s0.x, y: s0.y, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 8; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: s0.x + (s1.x - s0.x) * i / 8, y: s0.y + (s1.y - s0.y) * i / 8, button: 'left' });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: s1.x, y: s1.y, button: 'left', clickCount: 1 });
    await sleep(900);
    const after = await ev('JSON.stringify({x: Math.round(__bb.s.bmsX), y: Math.round(__bb.s.bmsY)})');
    console.log('после перетаскивания:', after);
    console.log('осталась на месте:', before !== after);
    await sleep(1500);
    console.log('через 1.5 с:', await ev('JSON.stringify({x: Math.round(__bb.s.bmsX), y: Math.round(__bb.s.bmsY)})'));

    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3, button: 'none' });
    await sleep(250);
    const sh = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ROOT, 'tools/shots/bms-manual.png'), Buffer.from(sh.data, 'base64'));
    console.log('ошибок JS:', errs.length);
  } finally {
    chrome.kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error(e); process.exit(1); });
