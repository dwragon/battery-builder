/* Проверка: клик по 3D ставит метки B−/C− и балансировки. */
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 9353;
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
    const click = async (x, y) => { for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type: t, x, y, button: t === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); };
    await send('Runtime.enable'); await send('Page.enable');
    await sleep(2200);

    const R = JSON.parse(await ev('JSON.stringify(document.getElementById("cv").getBoundingClientRect())'));
    await ev(`document.querySelector('[data-view="3d"]').click()`);
    await sleep(900);
    console.log('3D-вид, панель меток видна:', await ev('!document.getElementById("leadTools").hidden'));

    // B−/C−
    await ev(`document.querySelector('[data-lead="minus"]').click()`);
    await click(R.x + R.width / 2 - 60, R.y + R.height / 2 - 20);
    await sleep(600);
    console.log('leadMinus:', JSON.stringify(await ev('__bb.s.leadMinus')));
    // балансировка
    await ev(`document.querySelector('[data-lead="bal"]').click()`);
    await click(R.x + R.width / 2 + 80, R.y + R.height / 2 + 10);
    await sleep(600);
    console.log('leadBal:', JSON.stringify(await ev('__bb.s.leadBal')));

    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3, button: 'none' });
    await sleep(400);
    const s1 = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ROOT, 'tools/shots/contacts-3d.png'), Buffer.from(s1.data, 'base64'));

    await ev(`document.querySelector('[data-view="top"]').click()`);
    await sleep(700);
    const s2 = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ROOT, 'tools/shots/contacts-2d.png'), Buffer.from(s2.data, 'base64'));

    // снятие
    await ev(`document.getElementById('leadClear').click()`);
    await sleep(500);
    console.log('после снятия:', JSON.stringify(await ev('__bb.s.leadMinus')), JSON.stringify(await ev('__bb.s.leadBal')));
    console.log('ошибок JS:', errs.length, errs.join(' | '));
  } finally {
    chrome.kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error(e); process.exit(1); });
