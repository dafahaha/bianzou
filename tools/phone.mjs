/* 变奏 · 手机部署（一条命令）
   目标：手机上「装成 App、离线能用、提醒能弹」——这三件事在 Android 上都必须有真 HTTPS。
   局域网 http 能打开页面，但浏览器不给 Service Worker，所以装不了、也离不开网。

   用法：
     node tools/phone.mjs                 # 起服务 + 起 Cloudflare 快速隧道，打印 https 地址与二维码
     node tools/phone.mjs --lan           # 不起隧道，只给局域网 http 地址（能用，不能离线）
     node tools/phone.mjs --url https://x # 隧道你自己开好了（命名隧道 / Tailscale Funnel），只做宣告
     node tools/phone.mjs --port 5173 --no-server
     node tools/phone.mjs --no-qr

   收尾：Ctrl+C 会把隧道、服务、临时地址一起清干净。
*/

import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm, stat, chmod } from 'node:fs/promises';
import { createWriteStream, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces, platform, arch } from 'node:os';
import { matrix, renderText, toPNG } from './qr.js';

const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..';
const BIN_DIR = join(ROOT, 'tools', 'bin');
const DATA_DIR = join(ROOT, 'data');
const PHONE_JSON = join(DATA_DIR, 'phone.json');

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const val = (name, dft) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dft;
};

const PORT = Number(val('--port', process.env.PORT || 5173));
const LAN_ONLY = flag('--lan');
const NO_SERVER = flag('--no-server');
const NO_QR = flag('--no-qr');
const GIVEN_URL = val('--url', '');

let serverProc = null;
let tunnelProc = null;
let announced = null;      /* 当前对外宣告的地址 */
let closing = false;

/* ── 小工具 ── */
const C = {
  dim: s => '\x1b[2m' + s + '\x1b[0m',
  b: s => '\x1b[1m' + s + '\x1b[0m',
  red: s => '\x1b[31m' + s + '\x1b[0m',
  grn: s => '\x1b[32m' + s + '\x1b[0m',
  yel: s => '\x1b[33m' + s + '\x1b[0m'
};

function dw(s) {   /* 显示宽度：中日韩字符占两格，不然方框会歪 */
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    w += (c >= 0x1100 && (
      c <= 0x115f || c === 0x2329 || c === 0x232a ||
      (c >= 0x2e80 && c <= 0xa4cf && c !== 0x303f) ||
      (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) ||
      (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) ||
      (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1f64f) ||
      (c >= 0x1f900 && c <= 0x1f9ff)
    )) ? 2 : 1;
  }
  return w;
}

function box(lines, color = '') {
  const w = Math.max(...lines.map(dw));
  const top = '  ┌' + '─'.repeat(w + 6) + '┐';
  const bot = '  └' + '─'.repeat(w + 6) + '┘';
  const body = lines.map(l => {
    const pad = ' '.repeat(Math.max(0, w - dw(l)));
    return '  │   ' + color + l + '\x1b[0m' + pad + '   │';
  });
  return [top, ...body, bot].join('\n');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function alive(url, ms = 1200) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    return r.ok;
  } catch { return false; }
}

/* 隧道那头真的是我们的服务吗：
   1) /api/info 必须回出带 port 的 JSON；2) 首页必须是我们的页面（标题「变奏」）。
   有些免费隧道会给浏览器插一张服务商警告页 —— 那种地址能打开、但装不了 PWA，不算通。 */
async function tunnelReady(url, ms = 5000) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const [info, home] = await Promise.all([
      fetch(url + '/api/info', { signal: ctl.signal, headers: { 'Cache-Control': 'no-cache' } }),
      fetch(url + '/', { signal: ctl.signal, headers: { Accept: 'text/html' } })
    ]);
    clearTimeout(t);
    if (!info.ok || !home.ok) return false;
    const txt = await info.text();
    const html = await home.text();
    return /"port"\s*:/.test(txt) && /<title>\s*变奏\s*<\/title>/.test(html);
  } catch { return false; }
}

function lanAddr() {
  const virt = /vmware|virtualbox|vethernet|hyper-v|loopback|tailscale|zerotier|docker|wsl|tap|tun/i;
  const nets = networkInterfaces();
  const cand = [];
  for (const [name, list] of Object.entries(nets)) {
    for (const n of list || []) {
      if (n.family !== 'IPv4' || n.internal) continue;
      if (virt.test(name)) continue;
      cand.push({ name, address: n.address });
    }
  }
  const score = x => (/wi-?fi|wlan|无线/i.test(x.name) ? 3 : /以太|ethernet/i.test(x.name) ? 2 : 0)
    + (/^192\.168\./.test(x.address) ? 1 : 0);
  cand.sort((a, b) => score(b) - score(a));
  return cand[0] ? 'http://' + cand[0].address + ':' + PORT : null;
}

/* ── cloudflared：先找现成的，没有再下 ── */
function cfName() {
  return platform() === 'win32' ? 'cloudflared.exe' : 'cloudflared';
}

function localCF() {
  const p = join(BIN_DIR, cfName());
  return existsSync(p) ? p : null;
}

function cfDownloadURL() {
  const os = platform();
  const a = arch();
  const base = 'https://github.com/cloudflare/cloudflared/releases/latest/download/';
  if (os === 'win32') return base + (a === 'arm64' ? 'cloudflared-windows-arm64.exe' : 'cloudflared-windows-amd64.exe');
  if (os === 'darwin') return base + (a === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : 'cloudflared-darwin-amd64.tgz');
  return base + (a === 'arm64' ? 'cloudflared-linux-arm64' : 'cloudflared-linux-amd64');
}

async function whichCF() {
  const local = localCF();
  if (local) return local;

  /* 系统里装过就直接用 */
  const pathDirs = (process.env.PATH || '').split(platform() === 'win32' ? ';' : ':');
  for (const d of pathDirs) {
    const p = join(d, cfName());
    if (d && existsSync(p)) return p;
  }

  console.log(C.dim('  没找到 cloudflared，正在下载官方便携版到 tools/bin/ …'));
  await mkdir(BIN_DIR, { recursive: true });
  const url = cfDownloadURL();
  const out = join(BIN_DIR, cfName());
  try {
    const r = await fetch(url, { redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 1024 * 1024) throw new Error('文件太小，可能被网络拦了（' + buf.length + ' 字节）');
    if (out.endsWith('.tgz')) {
      throw new Error('macOS 下拿到的是压缩包，请手动解开：tar -xzf cloudflared-darwin-*.tgz -C tools/bin');
    }
    await writeFile(out, buf);
    if (platform() !== 'win32') await chmod(out, 0o755);
    console.log(C.grn('  下载好了：') + out + C.dim('（' + Math.round(buf.length / 1048576) + ' MB）'));
    return out;
  } catch (e) {
    const hint = platform() === 'win32'
      ? 'winget install --id Cloudflare.cloudflared'
      : platform() === 'darwin'
        ? 'brew install cloudflared'
        : 'sudo apt install cloudflared  （或见 https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/）';
    console.log(C.yel('  自动下载没成：' + (e && e.message)));
    console.log(C.yel('  你可以先装一下，再回来重跑这条命令：'));
    console.log('    ' + C.b(hint));
    console.log(C.dim('  装完直接重跑 node tools/phone.mjs 就行。'));
    return null;
  }
}

/* ── 服务端：没在跑就起一个 ── */
async function ensureServer() {
  if (NO_SERVER) return null;
  if (await alive('http://127.0.0.1:' + PORT + '/api/info')) {
    console.log(C.dim('  服务已经在跑了（:' + PORT + '），直接用它'));
    return null;
  }
  console.log(C.dim('  起本地服务 :' + PORT + ' …'));
  await mkdir(DATA_DIR, { recursive: true });
  const log = createWriteStream(join(DATA_DIR, 'server.log'), { flags: 'a' });
  const p = spawn(process.execPath, [join(ROOT, 'server.mjs')], {
    cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
  });
  p.stdout.pipe(log);
  p.stderr.pipe(log);
  p.stdout.on('data', () => {});
  for (let i = 0; i < 60; i++) {
    if (await alive('http://127.0.0.1:' + PORT + '/api/info', 600)) return p;
    await sleep(200);
  }
  throw new Error('本地服务没起来，看 data/server.log');
}

/* ── 隧道 ── */
function startTunnel(cf, proto) {
  const a = ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + PORT];
  if (proto) a.push('--protocol', proto);
  const p = spawn(cf, a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let buf = '';
  const onData = d => {
    buf += d.toString();
    const m = buf.match(/https:\/\/[a-z0-9][a-z0-9-]*\.trycloudflare\.com/);
    if (m && p.onURL) { const fn = p.onURL; p.onURL = null; fn(m[0]); }
  };
  p.stdout.on('data', onData);
  p.stderr.on('data', onData);
  p.on('exit', () => { const fn = p.onURL; p.onURL = null; if (fn) fn(null); });
  p.buf = () => buf;
  return p;
}

/* 备选：ssh 反向隧道。三家都免注册、都给真证书，按顺序试。
   Cloudflare 的快速隧道对某些出口 IP 会回 429（建得太频繁），这时候自动往下走。 */
const SSH_PROVIDERS = [
  {
    id: 'localhost.run',
    args: ['-o', 'StrictHostKeyChecking=no', '-o', 'ServerAliveInterval=30',
      '-o', 'ExitOnForwardFailure=yes', '-R', '80:127.0.0.1:' + PORT, 'nokey@localhost.run'],
    re: /https:\/\/[a-z0-9][a-z0-9-]*\.(?:app\.)?lhr\.life/,
    note: 'localhost.run（免费版会给带宽降速，但证书是真的、不插提示页）',
    tries: 2,
    wait: 60000
  }
];

/* 这两家会给浏览器插一张「免费隧道提示页」，地址能打开，但装不了 PWA —— 不放进默认链路，
   只在 --provider 里点名叫它们时才用。文档里也是这么写的。 */
const SSH_PROVIDERS_LAST = [
  {
    id: 'pinggy',
    args: ['-o', 'StrictHostKeyChecking=no', '-p', '443',
      '-R', '0:localhost:' + PORT, 'a.pinggy.io'],
    re: /https:\/\/[a-z0-9-]+\.(?:free\.pinggy\.net|run\.pinggy-free\.link)/,
    note: 'pinggy（免费版会插提示页，装 PWA 会被挡；隧道 60 分钟到期）'
  },
  {
    id: 'serveo',
    args: ['-o', 'StrictHostKeyChecking=no', '-o', 'ServerAliveInterval=30',
      '-R', '80:localhost:' + PORT, 'serveo.net'],
    re: /https:\/\/[a-z0-9-]+\.serveousercontent\.com/,
    note: 'serveo（免费版插警告页，装 PWA 会被挡）'
  }
];

function startTunnelSSH(provider) {
  const p = spawn('ssh', provider.args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let buf = '';
  const onData = d => {
    buf += d.toString();
    const m = buf.match(provider.re);
    if (m && p.onURL) { const fn = p.onURL; p.onURL = null; fn(m[0]); }
  };
  p.stdout.on('data', onData);
  p.stderr.on('data', onData);
  p.on('exit', () => { const fn = p.onURL; p.onURL = null; if (fn) fn(null); });
  p.buf = () => buf;
  p.provider = provider;
  return p;
}

/* 走 npm 的隧道：tunnelmole。免注册、真证书、不插提示页，实测比 localhost.run 稳。
   代价是要靠 npx 拉一个小包（第一次几十秒，之后走缓存）。 */
const NODE_PROVIDERS = [
  {
    id: 'tunnelmole',
    args: ['-y', 'tunnelmole', String(PORT)],
    re: /https:\/\/[a-z0-9][a-z0-9-]*\.tunnelmole\.net/,
    note: 'tunnelmole（免注册、真证书、不插提示页；首次会用 npx 拉一个小包）',
    tries: 1,
    wait: 120000
  }
];

function startTunnelNode(provider) {
  const isWin = platform() === 'win32';
  /* 从资源管理器/快捷方式双击起来时，PATH 里常常没有 node（沙箱运行时就是这样），
     npx 会报「不是内部或外部命令」。所以把 node 同目录塞进 PATH，并优先用绝对路径调 npx。 */
  const nodeDir = dirname(process.execPath);
  const env = { ...process.env, PATH: [nodeDir, process.env.PATH || ''].filter(Boolean).join(isWin ? ';' : ':') };
  const npxLocal = join(nodeDir, isWin ? 'npx.cmd' : 'npx');
  const cmd = existsSync(npxLocal) ? '"' + npxLocal + '"' : 'npx';
  const p = spawn(cmd, provider.args, {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: isWin, env
  });
  let buf = '';
  const onData = d => {
    buf += d.toString();
    const m = buf.match(provider.re);
    if (m && p.onURL) { const fn = p.onURL; p.onURL = null; fn(m[0]); }
  };
  p.stdout.on('data', onData);
  p.stderr.on('data', onData);
  p.on('exit', () => { const fn = p.onURL; p.onURL = null; if (fn) fn(null); });
  p.buf = () => buf;
  p.provider = provider;
  return p;
}

async function waitURL(p, ms, re) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    p.onURL = finish;
    const m = p.buf && re ? p.buf().match(re) : null;
    if (m) return finish(m[0]);
    setTimeout(() => finish(null), ms);
  });
}

function killTree(p) {
  if (!p || p.killed) return;
  try {
    if (platform() === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true });
    else p.kill('SIGTERM');
  } catch {}
}

/* ── 把地址告诉服务端，手机上「设置 → 同步 → 地址」一键就能填 ── */
async function announce(url) {
  announced = url;
  /* 模式得跟着地址走：--lan 给的是局域网 http，不能报成 tunnel，
     否则 /api/info 会说「有隧道」，手机端就分不清这个地址能不能离线 */
  const mode = url ? (url.startsWith('https') ? 'tunnel' : 'lan') : '';
  try {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(PHONE_JSON, JSON.stringify({ url, port: PORT, mode: mode || 'lan', at: new Date().toISOString() }, null, 2), 'utf8');
  } catch {}
  try {
    await fetch('http://127.0.0.1:' + PORT + '/api/phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, mode })
    });
  } catch {}
}

/* ── 收尾 ── */
async function cleanup(code = 0) {
  if (closing) return;
  closing = true;
  console.log('\n' + C.dim('  收尾中…'));
  try { await announce(''); } catch {}
  try { await rm(PHONE_JSON, { force: true }); } catch {}
  for (const p of [tunnelProc, serverProc]) {
    if (!p || p.killed) continue;
    try {
      if (platform() === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true });
      else p.kill('SIGTERM');
    } catch {}
  }
  await sleep(300);
  console.log(C.dim('  已停：隧道、本地服务、临时地址都清了。手机上的 App 还在，只是暂时连不上。\n'));
  process.exit(code);
}

process.on('SIGINT', () => cleanup(0));
process.on('SIGTERM', () => cleanup(0));
process.on('SIGHUP', () => cleanup(0));
process.on('SIGBREAK', () => cleanup(0));   /* Windows 上 Ctrl+Break */

/* 自动化验收用：父进程关掉 stdin 时走同一条收尾路径（Windows 没法给子进程发 Ctrl+C）。
   人手动跑的时候 stdin 是终端，不会触发。 */
if (process.env.PHONE_STDIN_EOF === '1') {
  process.stdin.resume();
  process.stdin.on('end', () => cleanup(0));
  process.stdin.on('close', () => cleanup(0));
}

/* ── 打印 ── */
function printHeadline(url, mode) {
  const lines = [
    mode === 'tunnel' ? '手机打开这个（https，能装 App、能离线）' : '手机打开这个（http，能用，但不能离线）',
    '',
    url,
    '',
    mode === 'tunnel' ? '同一 WiFi 或 4G 都行' : '手机要和电脑连着同一个 WiFi'
  ];
  console.log('\n' + box(lines, mode === 'tunnel' ? '\x1b[1;31m' : '\x1b[1;33m') + '\n');
}

function printQR(url) {
  try {
    const q = matrix(url, { ecc: 'L' });
    const art = renderText(q, { quiet: 2 });
    console.log('\x1b[47;30m' + art.split('\n').map(l => l + '  ').join('\n') + '\x1b[0m');
    console.log(C.dim('  ↑ 手机相机 / 微信扫一下就能打开（终端要是深色背景，这团白底就是要的）\n'));
  } catch (e) {
    console.log(C.yel('  二维码没画出来：' + e.message));
  }
}

function printSteps() {
  console.log(C.b('  装到手机主屏（Android Chrome）：'));
  console.log('    1. 用 Chrome 打开上面的地址');
  console.log('    2. 右上角 ⋮ → ' + C.b('添加到主屏幕') + ' / 安装应用');
  console.log('    3. 点「安装」→ 桌面多一个「变奏」图标，之后断网也能打开');
  console.log(C.dim('    iPhone：Safari 打开 → 分享 → 添加到主屏幕（iOS 只认 Safari）\n'));
}

/* ── 主流程 ── */
console.log(C.b('\n  变奏 · 手机部署\n'));

if (flag('--help') || flag('-h')) {
  console.log(`  用法：
    node tools/phone.mjs                 起服务 + Cloudflare 快速隧道（推荐）
    node tools/phone.mjs --lan           只给局域网 http 地址（能用，不能离线）
    node tools/phone.mjs --url <https>   隧道已经开好了，只做宣告
    node tools/phone.mjs --port 5173     换端口
    node tools/phone.mjs --no-server     服务我自己起着，别重复起
    node tools/phone.mjs --no-qr         不画二维码
    node tools/phone.mjs --provider ssh  只用 SSH 隧道（Cloudflare 快速隧道回 429 时用这个）
    node tools/phone.mjs --provider cf   只用 Cloudflare 快速隧道
    node tools/phone.mjs --provider tunnelmole   只用 tunnelmole（走 npx，免注册）
    node tools/phone.mjs --provider ssh  只用 SSH 反向隧道（localhost.run）
`);
  process.exit(0);
}

serverProc = await ensureServer();
if (NO_SERVER && !(await alive('http://127.0.0.1:' + PORT + '/api/info'))) {
  console.log(C.red('  --no-server 但 :' + PORT + ' 上没有服务在跑。先 node server.mjs，或去掉这个参数。'));
  await cleanup(1);
}

if (GIVEN_URL) {
  /* 用户自己开的隧道（命名隧道 / Tailscale Funnel），我们只负责宣告 */
  announced = GIVEN_URL;
  await announce(GIVEN_URL);
  printHeadline(GIVEN_URL, 'tunnel');
  if (!NO_QR) printQR(GIVEN_URL);
  printSteps();
  console.log(C.dim('  这个地址是你自己给的，Ctrl+C 只会清掉本地服务和临时地址文件，不会动你的隧道。'));
  await new Promise(() => {});
}

if (LAN_ONLY) {
  const url = lanAddr();
  if (!url) {
    console.log(C.red('  没找到局域网地址，检查一下是不是没连 WiFi。'));
    await cleanup(1);
  }
  await announce(url);
  printHeadline(url, 'lan');
  if (!NO_QR) printQR(url);
  printSteps();
  console.log(C.yel('  注意：http 下浏览器不注册 Service Worker —— 页面能用、同步能用，'));
  console.log(C.yel('        但不能「添加到主屏幕后离线打开」，也不弹稳定通知。'));
  console.log(C.dim('        要离线 + 通知，去掉 --lan，用隧道那个 https 地址。\n'));
  await new Promise(() => {});
}

/* 隧道模式 */
const PROVIDER = (val('--provider', '') || '').toLowerCase();   /* cf | ssh | ''=先 cf 再 ssh */

async function bringUpCloudflare() {
  const cf = await whichCF();
  if (!cf) return null;
  console.log(C.dim('  起 Cloudflare 快速隧道（零注册、真证书）…'));
  const re = /https:\/\/[a-z0-9][a-z0-9-]*\.trycloudflare\.com/;
  for (const proto of ['', 'http2']) {
    tunnelProc = startTunnel(cf, proto);
    const url = await waitURL(tunnelProc, 25000, re);
    if (url) return { url, name: 'cloudflare', note: 'Cloudflare 快速隧道' };
    const raw = (tunnelProc.buf() || '');
    killTree(tunnelProc);
    tunnelProc = null;
    if (/429/.test(raw)) {
      console.log(C.yel('  Cloudflare 回了 429：这条出口 IP 建隧道太频繁，它这会儿不给新地址。'));
      break;
    }
    console.log(C.dim('  没拿到地址，' + (proto ? '' : '换 http2 协议再试一次')));
  }
  return null;
}

/* 拿到地址不算数：必须真的从隧道那头读到我们自己的页面（免费版常会插提示页，那种装不了 PWA） */
async function usable(url) {
  for (let i = 0; i < 12; i++) {
    if (await tunnelReady(url, 6000)) return true;
    await sleep(900);
  }
  return false;
}

async function bringUpNode(only) {
  const list = only ? NODE_PROVIDERS.filter(p => p.id === only) : NODE_PROVIDERS;
  for (const prov of list) {
    const tries = prov.tries || 1;
    for (let attempt = 1; attempt <= tries; attempt++) {
      console.log(C.dim('  起 npm 隧道：' + prov.note + (tries > 1 ? '（第 ' + attempt + '/' + tries + ' 次）' : '') + ' …'));
      tunnelProc = startTunnelNode(prov);
      const url = await waitURL(tunnelProc, prov.wait || 90000, prov.re);
      if (url && await usable(url)) return { url, name: prov.id, note: prov.note };
      if (url) console.log(C.yel('  地址给了，但那头回的不是我们的页面（被插了提示页），换下一家。'));
      const tail = (tunnelProc.buf() || '').split('\n').filter(x => x.trim()).slice(-2).join(' / ');
      killTree(tunnelProc);
      tunnelProc = null;
      if (!url) console.log(C.dim('  这家没给地址' + (tail ? '（' + tail.replace(/\s+/g, ' ').slice(0, 110) + '）' : '') + (attempt < tries ? '，再试一次' : '')));
      if (url) break;
    }
  }
  return null;
}

async function bringUpSSH(only) {
  if (!(await hasCmd('ssh'))) {
    console.log(C.yel('  本机没有 ssh 客户端，SSH 隧道这几家也走不了。'));
    return null;
  }
  const named = only ? SSH_PROVIDERS.concat(SSH_PROVIDERS_LAST).filter(p => p.id === only) : SSH_PROVIDERS;
  for (const prov of named) {
    const tries = prov.tries || 1;
    for (let attempt = 1; attempt <= tries; attempt++) {
      console.log(C.dim('  起 SSH 反向隧道：' + prov.note + (tries > 1 ? '（第 ' + attempt + '/' + tries + ' 次）' : '') + ' …'));
      tunnelProc = startTunnelSSH(prov);
      const url = await waitURL(tunnelProc, prov.wait || 45000, prov.re);
      if (url && await usable(url)) return { url, name: prov.id, note: prov.note };
      if (url) console.log(C.yel('  地址给了，但那头回的不是我们的页面（免费版插了提示页），换下一家。'));
      const tail = (tunnelProc.buf() || '').split('\n').filter(x => x.trim()).slice(-3).join(' / ');
      killTree(tunnelProc);
      tunnelProc = null;
      if (!url) console.log(C.dim('  这家没给地址' + (tail ? '（' + tail.slice(0, 110) + '）' : '') + (attempt < tries ? '，再试一次' : '')));
      if (url) break;
    }
  }
  return null;
}

async function hasCmd(name) {
  const dirs = (process.env.PATH || '').split(platform() === 'win32' ? ';' : ':');
  const exts = platform() === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const d of dirs) for (const e of exts) if (d && existsSync(join(d, name + e))) return true;
  return false;
}

let picked = null;
if (PROVIDER === 'ssh') picked = await bringUpSSH();
else if (NODE_PROVIDERS.some(p => p.id === PROVIDER)) picked = await bringUpNode(PROVIDER);
else if (PROVIDER && PROVIDER !== 'cf') picked = await bringUpSSH(PROVIDER);
else if (PROVIDER === 'cf') picked = await bringUpCloudflare();
else {
  picked = await bringUpCloudflare();
  if (!picked) picked = await bringUpNode();
  if (!picked) picked = await bringUpSSH();
}

if (!picked) {
  console.log(C.red('\n  隧道都没成。常见原因：公司网/校园网拦了出站（QUIC、22 端口、npm 源），或云端临时抽风。'));
  console.log(C.yel('  退一步：先用局域网地址把页面打开（不能离线）。'));
  const url = lanAddr();
  if (url) { await announce(url); printHeadline(url, 'lan'); if (!NO_QR) printQR(url); }
  console.log(C.dim('  网络通了再重跑 node tools/phone.mjs。\n'));
  await new Promise(() => {});
}

const url = picked.url;
/* 手机第一次打开就自动开同步：地址带 ?join=1（手机上是新设备，会去把电脑那份取回来） */
const joinUrl = url.replace(/\/+$/, '') + '/?join=1';

/* 等它真的能访问（隧道刚建好那一两秒会有 502） */
let ok = false;
for (let i = 0; i < 20; i++) {
  if (await tunnelReady(url, 5000)) { ok = true; break; }
  await sleep(800);
}

await announce(url);
printHeadline(joinUrl, 'tunnel');
if (!NO_QR) printQR(joinUrl);
printSteps();
if (picked.name !== 'cloudflare') {
  console.log(C.dim('  （走的是 ' + picked.note + '：Cloudflare 快速隧道这次没给地址。能力一样，证书也是真的。）'));
}
if (ok) console.log(C.grn('  ✓ 隧道已通，' + url + '/api/info 可访问'));
else console.log(C.yel('  ⚠ 隧道地址拿到了，但 /api/info 还没响应，再等几秒或刷新一次'));

/* 顺手把二维码存一份，方便发到手机或贴进文档 */
try {
  const png = toPNG(matrix(joinUrl, { ecc: 'L' }), 8);
  await mkdir(join(ROOT, 'screenshots'), { recursive: true });
  await writeFile(join(ROOT, 'screenshots', 'phone-qr.png'), png);
  console.log(C.dim('  二维码也存了一份：screenshots/phone-qr.png'));
} catch {}

/* 把地址同步到线上那个永久入口（GitHub Pages 的 tunnel.json）。
   手机上的壳每次打开先读它，所以隧道换了域名也不用改地址。
   发不上去不影响扫码，所以只等一小会，失败就当没这回事。 */
try {
  const env = { ...process.env, PATH: dirname(process.execPath) + ';' + (process.env.PATH || '') };
  const pub = spawn(process.execPath, [join(ROOT, 'tools', 'publish-tunnel.mjs'), url], {
    cwd: ROOT, env, stdio: 'inherit'
  });
  await Promise.race([new Promise(r => pub.on('exit', r)), sleep(25000)]);
} catch (e) {
  console.log(C.dim('  （地址没发到线上入口，不影响手机扫码）'));
}

console.log(C.dim('\n  Ctrl+C 收尾（隧道和地址会一起清掉）\n'));
/* 用定时器占住事件循环：没有控制台、标准输入被关掉时，进程也不会自己退出
   （以前只 await 一个永不 resolve 的 Promise，stdin EOF 后 node 会带着
    "unsettled top-level await" 警告直接退出，隧道就跟着没了） */
const keepAlive = setInterval(() => {}, 1 << 30);
void keepAlive;
await new Promise(() => {});
