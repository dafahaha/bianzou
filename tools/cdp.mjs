/* 用 CDP 驱动一个真浏览器：
   node tools/cdp.mjs <url> --eval "表达式" [--wait 毫秒] [--click "选择器"]

   为什么要这个：soundtest / uitest 这类页面必须「真点一下」才有结果，
   --dump-dom 点不了人。CDP 能真点、真读，也不需要装 puppeteer。

   PWA 可安装性（浏览器自己的判定，不是我们猜）：
   node tools/cdp.mjs http://127.0.0.1:5173/ --pwacheck
       打一份 JSON：manifest 解析结果 + getInstallabilityErrors + SW 状态 + 图标能否取到
   */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const args = process.argv.slice(2);
const url = args[0];
if (!url) { console.error('用法: node tools/cdp.mjs <url> --eval "expr" [--wait ms] [--click sel]'); process.exit(2); }

const opt = { eval: '', wait: 1500, click: '', port: 9333, width: 412, height: 920, shot: '', after: 0, dpr: 2, pwacheck: false, headed: false };
for (let i = 1; i < args.length; i++) {
  const a = args[i];
  if (a === '--eval') opt.eval = args[++i];
  else if (a === '--wait') opt.wait = Number(args[++i]);
  else if (a === '--after') opt.after = Number(args[++i]);
  else if (a === '--click') opt.click = args[++i];
  else if (a === '--shot') opt.shot = args[++i];
  else if (a === '--dpr') opt.dpr = Number(args[++i]);
  else if (a === '--port') opt.port = Number(args[++i]);
  else if (a === '--pwacheck') opt.pwacheck = true;
  else if (a === '--headed') opt.headed = true;
}

const profile = 'C:\\Users\\hahaha\\AppData\\Local\\Temp\\bzc-' + Date.now();
const headless = opt.headed ? [] : ['--headless=new'];
const child = spawn(EDGE, [
  ...headless, '--disable-gpu', '--no-first-run', '--no-default-browser-check',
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
  if (opt.pwacheck) {
    /* 让浏览器自己回答：这份站点能不能装 */
    let man = null, instErr = null;
    try { man = await send('Page.getAppManifest'); } catch (e) { man = { error: e.message }; }
    try { instErr = await send('Page.getInstallabilityErrors'); } catch (e) { instErr = { error: e.message }; }

    const dev = await evaluate(`(async () => {
      const out = { sw: null, cacheNames: [], cacheCount: 0, icons: [], manifestLink: '' };
      const link = document.querySelector('link[rel=manifest]');
      out.manifestLink = link ? link.getAttribute('href') : '';
      if ('serviceWorker' in navigator) {
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 12000))]);
        if (reg) {
          /* 免费隧道慢的时候 install 会卡在 activating，等它真 activated 再判 */
          const waitAct = st => (st && st.state !== 'activated')
            ? new Promise(res => {
                const t = setTimeout(res, 20000);
                st.addEventListener('statechange', () => { if (st.state === 'activated') { clearTimeout(t); res(); } });
              })
            : Promise.resolve();
          await waitAct(reg.installing || reg.waiting || reg.active);
          if (reg.waiting && reg.waiting.state !== 'activated') await waitAct(reg.waiting);
        }
        const live = reg && (reg.active || reg.waiting || reg.installing);
        out.sw = live ? live.state : (reg ? 'no-active' : 'not-ready');
        out.controller = !!navigator.serviceWorker.controller;
        out.scope = reg ? reg.scope : '';
      }
      try {
        out.cacheNames = await caches.keys();
        for (const n of out.cacheNames) out.cacheCount += (await (await caches.open(n)).keys()).length;
      } catch (e) { out.cacheError = String(e && e.message); }
      const mf = await fetch((out.manifestLink || './manifest.webmanifest'), { cache: 'no-store' }).then(r => r.json()).catch(() => null);
      for (const ic of (mf && mf.icons) || []) {
        const r = await fetch(ic.src, { cache: 'no-store' }).then(async x => ({
          src: ic.src, sizes: ic.sizes, purpose: ic.purpose, status: x.status,
          type: x.headers.get('content-type'), bytes: (await x.blob()).size
        })).catch(e => ({ src: ic.src, error: String(e && e.message) }));
        out.icons.push(r);
      }
      out.display = mf && mf.display;
      out.start_url = mf && mf.start_url;
      out.title = document.title;
      return out;
    })()`);

    const pack = {
      url,
      manifest: man && man.url ? { url: man.url, errors: (man.errors || []).map(e => e.message || e) } : man,
      installabilityErrors: (instErr && instErr.installabilityErrors || []).map(e => e.errorId + (e.errorArguments ? ' ' + JSON.stringify(e.errorArguments) : '')),
      page: dev.value || { error: dev.error }
    };
    console.log(JSON.stringify(pack, null, 2));
    const errs = (pack.installabilityErrors || []).length;
    const manErrs = (pack.manifest && pack.manifest.errors || []).length;
    const swOk = pack.page && pack.page.sw === 'activated';
    const iconsOk = pack.page && (pack.page.icons || []).length > 0 && pack.page.icons.every(i => i.status === 200 && i.bytes > 1000);
    console.log('PWACHECK ' + ((errs === 0 && manErrs === 0 && swOk && iconsOk) ? 'PASS' : 'FAIL') +
      ' → installability=' + errs + ' manifestErrors=' + manErrs + ' sw=' + (pack.page && pack.page.sw) + ' icons=' + ((pack.page && pack.page.icons || []).length));
    bye(errs === 0 && manErrs === 0 && swOk && iconsOk ? 0 : 3);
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
