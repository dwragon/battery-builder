/* Минимизация при BMS «сбоку»: контур меньше нужного — должен увеличиться. */
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 9358;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-'));
  const page = 'file:///' + path.join(ROOT, 'battery_builder.html').replace(/\\/g, '/');
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--hide-scrollbars', '--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--window-size=1820,921', page], { stdio: 'ignore' });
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
    const w = () => ev('(document.getElementById("warn")||{}).textContent || ""');
    const geom = () => ev('JSON.stringify({tb:__bb.s.tb, th:__bb.s.th, ta:__bb.s.ta, bmsX:__bb.s.bmsX, bmsY:__bb.s.bmsY, bang:__bb.s.bang})');
    const cells = async () => ((await w()).match(/Помещается: (\d+)/) || [])[1];
    const short = async () => ((await w()).match(/Не помещается: нужно (\d+), мест (\d+)/) || []).slice(1).join('/');

    await set('shape', 'tri'); await set('tb', 380); await set('th', 225); await set('ta', 330);
    await set('S', 20); await set('P', 4); await set('pack', 'hex'); await set('bmsPos', 'side'); await sleep(1200);
    console.log('до :', await geom(), '| банок:', await cells(), '| не помещается:', await short());
    await ev(`document.getElementById('cFit').click()`); await sleep(1200);
    console.log('после:', await geom(), '| банок:', await cells(), '| не помещается:', await short());
    console.log('сообщение:', (await ev('document.getElementById("msg").textContent')).slice(0, 120));
    const log = String(await ev('(window.DIAG ? DIAG.text() : "").split("\\n").filter(function(l){return /подгонка|корпус/.test(l)}).slice(-6).join("\\n")'));
    console.log('журнал:\n' + log);
    console.log('ошибок JS:', errs.length, errs.join(' | '));
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3, button: 'none' });
    await sleep(300);
    const sh = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ROOT, 'tools/shots/fit-side.png'), Buffer.from(sh.data, 'base64'));
  } finally {
    chrome.kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error(e); process.exit(1); });
