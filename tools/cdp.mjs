/* 用 CDP 驱动一个真浏览器：
   node tools/cdp.mjs <url> --eval "表达式" [--wait 毫秒] [--click "选择器"]

   为什么要这个：soundtest / uitest 这类页面必须「真点一下」才有结果，
   --dump-dom 点不了人。CDP 能真点、真读，也不需要装 puppeteer。
   */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const args = process.argv.slice(2);
const url = args[0];
if (!url) { console.error('用法: node tools/cdp.mjs <url> --eval "expr" [--wait ms] [--click sel]'); process.exit(2); }

const opt = { eval: '', wait: 1500, click: '', port: 9333, width: 412, height: 920, shot: '', after: 0, dpr: 2 };
for (let i = 1; i < args.length; i++) {
  const a = args[i];
  if (a === '--eval') opt.eval = args[++i];
  else if (a === '--wait') opt.wait = Number(args[++i]);
  else if (a === '--after') opt.after = Number(args[++i]);
  else if (a === '--click') opt.click = args[++i];
  else if (a === '--shot') opt.shot = args[++i];
  else if (a === '--dpr') opt.dpr = Number(args[++i]);
  else if (a === '--port') opt.port = Number(args[++i]);
}

const profile = 'C:\\Users\\hahaha\\AppData\\Local\\Temp\\bzc-' + Date.now();
const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--autoplay-policy=no-user-gesture-required',
  '--remote-debugging-port=' + opt.port,
  '--user-data-dir=' + profile,
  '--window-size=' + opt.width + ',' + opt.height,
  'about:blank'
], { stdio: 'ignore' });

function bye(code, msg) {
  if (msg) console.log(msg);
  try { child.kill('SIGKILL'); } catch (e) {}
  process.exit(code);
}

async function waitDevtools() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + opt.port + '/json/version');
      if (r.ok) return;
    } catch (e) {}
    await sleep(120);
  }
  throw new Error('devtools 没起来');
}

await waitDevtools();

const tab = await (await fetch('http://127.0.0.1:' + opt.port + '/json/new?' + encodeURIComponent(url), { method: 'PUT' })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
let id = 0;
const waiting = new Map();
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
});
await new Promise(r => ws.addEventListener('open', r, { once: true }));

function send(method, params) {
  return new Promise((res, rej) => {
    const myId = ++id;
    waiting.set(myId, m => m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result));
    ws.send(JSON.stringify({ id: myId, method, params: params || {} }));
  });
}

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', {
    expression: expr, returnByValue: true, awaitPromise: true, userGesture: true
  });
  if (r.exceptionDetails) return { error: r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || '') };
  return { value: r.result && r.result.value };
}

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: opt.width, height: opt.height, deviceScaleFactor: opt.dpr, mobile: true
  });
  await sleep(opt.wait);

  if (opt.click) {
    const sel = JSON.stringify(opt.click);
    const r = await evaluate('(function(){var e=document.querySelector(' + sel + ');if(!e)return "NOEL";e.click();return "OK";})()');
    if (r.error) console.error('click error:', r.error);
    await sleep(1200);
  }
  if (opt.eval) {
    const r = await evaluate(opt.eval);
    console.log(r.error ? 'ERROR: ' + r.error : (typeof r.value === 'string' ? r.value : JSON.stringify(r.value)));
  }
  if (opt.after) await sleep(opt.after);
  if (opt.shot) {
    const { writeFileSync } = await import('node:fs');
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(opt.shot, Buffer.from(r.data, 'base64'));
    console.log('shot -> ' + opt.shot);
  }
  bye(0);
} catch (e) {
  bye(1, 'FAIL: ' + e.message);
}
