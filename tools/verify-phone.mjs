/* 变奏 · 手机部署验收（真跑，不推断）
   用法：node tools/verify-phone.mjs https://xxx.trycloudflare.com [--shotdir screenshots]

   它干四件事：
   1) 用真 Chromium 打开这个 https 地址，等 Service Worker 接管，列 caches 里到底存了什么；
   2) 断网后刷新，看页面还能不能起来（离线可用性的唯一证据）；
   3) 从公网抓 /key.txt 与 /data/phone.json，必须 403；
   4) 两台「设备」通过这个 https 域名走 /api/sync，验证 LWW（后写的赢、旧的不覆盖）。
*/
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const args = process.argv.slice(2);
const URL0 = (args[0] || '').replace(/\/$/, '');
const shotIdx = args.indexOf('--shotdir');
const SHOT_DIR = shotIdx >= 0 ? args[shotIdx + 1] : 'screenshots';

/* localhost 按规范算「安全上下文」，SW 一样能注册，所以本机自检允许 http://127.0.0.1 */
const LOCAL = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/;
if (!/^https:\/\//.test(URL0) && !LOCAL.test(URL0)) {
  console.log('用法：node tools/verify-phone.mjs https://xxx.trycloudflare.com [--shotdir screenshots]');
  console.log('     本机自检也可以：node tools/verify-phone.mjs http://127.0.0.1:5173');
  process.exit(2);
}
if (LOCAL.test(URL0)) console.log('  （本机地址：localhost 属安全上下文，SW 与离线同样能验；403 与 LWW 一并测）\n');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
function check(name, ok, extra = '') {
  results.push({ name, ok, extra });
  console.log((ok ? '  PASS ' : '  FAIL ') + name + (extra ? ' → ' + extra : ''));
}

/* ── 1. 起浏览器 ── */
mkdirSync(SHOT_DIR, { recursive: true });
const port = 9444;
const profile = 'C:\\Users\\hahaha\\AppData\\Local\\Temp\\bzv-' + Date.now();
const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
  '--window-size=412,920', 'about:blank'
], { stdio: 'ignore' });

function bye(code) { try { child.kill('SIGKILL'); } catch {} process.exit(code); }

for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:' + port + '/json/version'); if (r.ok) break; } catch {}
  await sleep(120);
}
const tab = await (await fetch('http://127.0.0.1:' + port + '/json/new?' + encodeURIComponent('about:blank'), { method: 'PUT' })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
let id = 0;
const waiting = new Map();
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
});
await new Promise(r => ws.addEventListener('open', r, { once: true }));
const send = (method, params) => new Promise((res, rej) => {
  const myId = ++id;
  waiting.set(myId, m => m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result));
  ws.send(JSON.stringify({ id: myId, method, params: params || {} }));
});
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) return { error: (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text };
  return { value: r.result && r.result.value };
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const p = join(SHOT_DIR, name);
  writeFileSync(p, Buffer.from(r.data, 'base64'));
  return p;
}

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 920, deviceScaleFactor: 2, mobile: true });

/* ── 2. 首次访问 ── */
await send('Page.navigate', { url: URL0 + '/' });
await sleep(6000);

const first = await ev('document.title + "|" + (document.querySelector(".day-empty") ? "empty" : "list")');
check('首屏能起来（https 打开不白屏）', !first.error && /变奏/.test(String(first.value || '')), String(first.value || first.error));

/* Service Worker 注册 */
const swState = await ev(`(async () => {
  if (!navigator.serviceWorker) return 'no-sw-api';
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise(r => setTimeout(() => r(null), 15000))
  ]);
  if (!reg) return 'not-ready';
  /* install 之后会短暂处于 activating，等它真的 activated 再判 */
  const act = reg.active || reg.waiting || reg.installing;
  const waitAct = st => st && st.state !== 'activated'
    ? new Promise(res => {
        const t = setTimeout(res, 12000);
        st.addEventListener('statechange', () => {
          if (st.state === 'activated') { clearTimeout(t); res(); }
        });
      })
    : Promise.resolve();
  await waitAct(act);
  if (reg.installing && reg.installing.state !== 'activated') await waitAct(reg.installing);
  if (reg.waiting && reg.waiting.state !== 'activated') await waitAct(reg.waiting);
  const live = reg.active || reg.waiting || reg.installing;
  return 'ready:' + (live ? live.state : 'none') + ':' + (!!navigator.serviceWorker.controller);
})()`);
check('Service Worker 注册成功', String(swState.value || '').startsWith('ready:activated'), String(swState.value || swState.error));

/* 再刷一次，让 SW 接管这个页面（首访时 controller 往往是 null） */
await send('Page.reload', { ignoreCache: false });
await sleep(4000);
const ctrl = await ev('!!navigator.serviceWorker.controller');
check('Service Worker 已接管页面', ctrl.value === true, String(ctrl.value));

/* 缓存里到底有什么 */
const cached = await ev(`(async () => {
  const names = await caches.keys();
  const out = { names, urls: [] };
  for (const n of names) {
    const c = await caches.open(n);
    const keys = await c.keys();
    out.urls.push(...keys.map(r => new URL(r.url).pathname));
  }
  out.urls = [...new Set(out.urls)];
  return JSON.stringify(out);
})()`);
let cacheInfo = { names: [], urls: [] };
try { cacheInfo = JSON.parse(cached.value); } catch {}
/* sw.js 自己不参与预缓存（浏览器会单独管它），这里查的是真正撑起离线首屏的那几件 */
const need = ['/index.html', '/app.css', '/manifest.webmanifest', '/js/ui.js', '/js/ai.js', '/js/paper.js'];
const missing = need.filter(f => !cacheInfo.urls.some(u => u === f || u.endsWith(f)));
check('缓存里有完整 App Shell（' + need.length + ' 个关键件）', missing.length === 0,
  cacheInfo.names.join(',') + (missing.length ? ' 缺：' + missing.join(',') : ' 共 ' + cacheInfo.urls.length + ' 个文件'));

const online = await shot('phone-1-online.png');

/* ── 3. 断网刷新 ── */
await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
await sleep(500);
const offlineFlag = await ev('navigator.onLine');
await send('Page.reload', { ignoreCache: false });
await sleep(5000);
const offlineView = await ev(`JSON.stringify({
  title: document.title,
  onLine: navigator.onLine,
  hasApp: !!document.querySelector('#qbar, .qbar, .day-empty, .blk, .sheet'),
  text: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 80),
  bodyLen: document.body.innerHTML.length
})`);
let ov = {};
try { ov = JSON.parse(offlineView.value); } catch {}
check('断网后仍能打开（离线可用）', ov.hasApp === true && ov.bodyLen > 500,
  'onLine=' + ov.onLine + ' 文本「' + (ov.text || '').slice(0, 40) + '…」');
/* 给这张截图盖个「离线」角标，不然和在线那张长得一样，看不出证据 */
await ev(`(() => {
  const d = document.createElement('div');
  d.textContent = '✈ 断网状态 · 页面仍从缓存打开';
  d.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:99999;' +
    'background:#2b2b2b;color:#fff;font:600 12px/1.5 -apple-system,"Microsoft YaHei",sans-serif;' +
    'padding:5px 12px;border-radius:999px;white-space:nowrap;letter-spacing:0;' +
    'box-shadow:0 4px 14px rgba(0,0,0,.25)';
  document.body.appendChild(d);
})()`);
await sleep(300);
const offlineShot = await shot('phone-2-offline.png');

/* 恢复网络 */
await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

/* ── 4. 公网 403 白名单 ── */
for (const path of ['/key.txt', '/data/phone.json', '/data/sync.json', '/.git/config', '/.env', '/data']) {
  let code = 0, note = '';
  try {
    const r = await fetch(URL0 + path, { redirect: 'manual' });
    code = r.status;
    if (code === 200) note = (await r.text()).slice(0, 40).replace(/\s+/g, ' ');
  } catch (e) { note = 'fetch 失败 ' + e.message; }
  check('公网访问 ' + path + ' 被挡（403）', code === 403, 'HTTP ' + code + (note ? ' 内容：' + note : ''));
}

/* ── 4b. 服务端自报的地址要和真实情况一致（别把局域网地址说成隧道） ── */
{
  let info = null;
  try { info = await (await fetch(URL0 + '/api/info')).json(); } catch (e) { info = { error: e.message }; }
  const isHttps = /^https:/.test(URL0);
  const consistent = info && !info.error && (
    isHttps
      ? (info.mode === 'tunnel' && info.tunnel === URL0 && info.phone === URL0)
      : (info.mode === 'lan' ? info.tunnel === null : info.tunnel === URL0)
  );
  check('服务端 /api/info 自报的对外地址与真实一致', consistent,
    info && !info.error ? ('mode=' + info.mode + ' tunnel=' + info.tunnel + ' phone=' + info.phone) : ('取不到：' + (info && info.error)));
}

/* ── 5. 两台设备走隧道同步（LWW） ── */
const t0 = Date.now();
const post = async (at, device, title) => {
  const r = await fetch(URL0 + '/api/sync', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      at, device,
      doc: { entries: [{ id: 'e-' + device, title, date: '2026-12-22', block: 'am', done: false, updatedAt: at }] }
    })
  });
  return r.json();
};

const a = await post(t0, 'phone', '手机上记的');
const b = await post(t0 + 1000, 'desktop', '电脑上改的');
const stale = await post(t0 + 500, 'old', '更旧的一次写入');
const got = await (await fetch(URL0 + '/api/sync')).json();

check('A 设备写入被收下', a.wrote === true, 'at=' + a.at);
check('B 设备后写覆盖（LWW）', b.wrote === true, 'at=' + b.at);
check('旧时间戳不覆盖新数据', stale.wrote === false, '返回 at=' + stale.at);
check('隧道读取回来的是最新那份', got.doc && got.doc.entries[0].title === '电脑上改的',
  got.doc ? got.doc.entries[0].title + ' @at=' + got.at : 'doc 为空');

/* ── 收尾 ── */
const pass = results.filter(r => r.ok).length;
console.log('\n  ' + pass + ' passed, ' + (results.length - pass) + ' failed');
console.log('  截图：' + online + ' / ' + offlineShot);
console.log('  设备侧命中：' + JSON.stringify({ cacheNames: cacheInfo.names, cachedFiles: cacheInfo.urls.length, offlineOnLine: offlineFlag.value }));
bye(pass === results.length ? 0 : 1);
