/* Проверка галочки «Контакты к BMS»: выводы и раскладка должны сойтись к плате. */
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 9347;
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
    const rows = async () => JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#stats tr')].map(r => [r.cells[0].textContent, r.cells[1].textContent]))`));
    const warn = () => ev('document.getElementById("warn").textContent');
    const shot = async n => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3, button: 'none' });
      await sleep(200);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ROOT, 'tools/shots', n + '.png'), Buffer.from(r.data, 'base64'));
    };

    await set('cw', 480); await set('ch', 96); await set('S', 20); await set('P', 4);
    await set('layout', 'smart'); await set('bmsPos', 'top'); await sleep(900);
    let st = await rows();
    console.log('без галочки:', JSON.stringify(st.filter(r => /Выводы|B−/.test(r[0]))));
    console.log('  warn:', (await warn()).split('\n').filter(w => /B−|Вывод|раскладк/.test(w)).join(' | ') || '—');

    await set('contactsToBms', true); await sleep(1200);
    st = await rows();
    console.log('с галочкой :', JSON.stringify(st.filter(r => /Выводы|B−/.test(r[0]))));
    console.log('  warn:', (await warn()).split('\n').filter(w => /B−|Вывод|раскладк/.test(w)).join(' | ') || '—');
    await shot('bms-leads');
    console.log('ошибок JS:', errs.length);
  } finally {
    chrome.kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error(e); process.exit(1); });
