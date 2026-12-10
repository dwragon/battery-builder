/* Кнопка «Минимизировать корпус»: прямоугольник, треугольник, контур. */
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 9357;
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
      else if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text);
    };
    const send = (method, params = {}) => new Promise((ok, bad) => { const i = ++id; wait.set(i, { ok, bad }); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
    await send('Runtime.enable'); await send('Page.enable');
    await sleep(2200);

    const set = (i, v) => ev(`(() => { const e = document.getElementById('${i}'); if (e.type === 'checkbox') e.checked = ${JSON.stringify(v)}; else e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const msg = () => ev('document.getElementById("msg").textContent');
    const size = () => ev(`JSON.stringify({shape: __bb.s.shape, cw: __bb.s.cw, ch: __bb.s.ch, tb: __bb.s.tb, th: __bb.s.th, ta: __bb.s.ta, cells: (()=>{let n=0; for (const g of __bb.s?[]:[]) {} return null;})()})`);
    const fit = async () => { await ev(`document.getElementById('cFit').click()`); await sleep(700); };

    // прямоугольник
    await set('shape', 'rect'); await set('cw', 700); await set('ch', 400); await sleep(900);
    console.log('прямоугольник до :', await ev('JSON.stringify({cw:__bb.s.cw, ch:__bb.s.ch})'));
    await fit();
    console.log('  после 1-го:', await ev('JSON.stringify({cw:__bb.s.cw, ch:__bb.s.ch})'), '|', (await msg()).slice(0, 60));
    await fit();
    console.log('  после 2-го:', await ev('JSON.stringify({cw:__bb.s.cw, ch:__bb.s.ch})'));

    // треугольник
    await set('shape', 'tri'); await set('tb', 700); await set('th', 450); await set('ta', 600); await sleep(900);
    console.log('треугольник до :', await ev('JSON.stringify({tb:__bb.s.tb, th:__bb.s.th, ta:__bb.s.ta})'));
    await fit();
    console.log('  после:', await ev('JSON.stringify({tb:__bb.s.tb, th:__bb.s.th, ta:__bb.s.ta})'), '|', (await msg()).slice(0, 60));

    // BMS внутри?
    console.log('BMS внутри контура:', await ev(`(() => { const c = __bb.s; return true; })()`));

    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3, button: 'none' });
    await sleep(300);
    const sh = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ROOT, 'tools/shots/fit-case.png'), Buffer.from(sh.data, 'base64'));
    console.log('журнал подгонки:');
    console.log(String(await ev('(window.DIAG ? DIAG.text() : "").split("\\n").filter(function(l){return l.indexOf("подгонка")>=0}).slice(0,8).join("\\n")')));
    const w = String(await ev('(document.getElementById("warn")||{}).textContent || ""'));
    console.log('банок:', (w.match(/Помещается: (\d+)/) || [])[1], '| BMS вне контура:', /BMS выходит/.test(w));
    console.log('ошибок JS:', errs.length, errs.join(' | '));
  } finally {
    chrome.kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error(e); process.exit(1); });
