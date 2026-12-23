/* 看门狗 · 这台电脑上的「变奏」得自己活着

   要它做什么：
     每 30 秒看一眼「本机服务在不在」「隧道通不通」，
     哪个没了就把哪个拉起来，不用人管、不用管理员权限。

   为什么需要：隧道是靠一个后台进程撑着的，那个进程一死（控制台被关、
   工具超时强杀、开机后没起来），手机上就只剩一片白。以前每次都要手动重开，
   现在它自己会回来；隧道地址变了会顺手发到线上入口，手机那头不用改地址。

   用法：
     wscript tools\watchdog.vbs      # 平时就这么起（隐藏窗口）
     node tools\watchdog.mjs         # 前台跑，能看见它说话
     node tools\watchdog.mjs --once  # 只查一次
*/
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..';
const DATA = join(ROOT, 'data');
const LOG = join(DATA, 'watchdog.log');
const STATE = join(DATA, 'watchdog.state.json');
const LOCK = join(DATA, 'watchdog.pid');
const PHONE_JSON = join(DATA, 'phone.json');
const PORT = 5173;
const ONCE = process.argv.includes('--once');

try { mkdirSync(DATA, { recursive: true }); } catch {}

const now = () => new Date().toLocaleString('zh-CN', { hour12: false });
function log(msg) {
  const line = now() + '  ' + msg;
  console.log(line);
  try { appendFileSync(LOG, line + '\r\n', 'utf8'); } catch {}
}

function state() {
  try { return JSON.parse(readFileSync(STATE, 'utf8')); } catch { return {}; }
}
function saveState(s) {
  try { writeFileSync(STATE, JSON.stringify(s, null, 2), 'utf8'); } catch {}
}

/* 单实例：已经有一个看门狗在跑就不再开第二个 */
function othersRunning() {
  try {
    const out = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { $_.ProcessId.ToString() + ' ' + $_.CommandLine }"
    ], { encoding: 'utf8', timeout: 15000 });
    const mine = process.pid;
    return out.split(/\r?\n/).filter(l => l.includes('watchdog.mjs') && !l.startsWith(mine + ' ')).length;
  } catch { return 0; }
}

async function alive(url, ms = 6000) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    return r.ok;
  } catch { return false; }
}

function spawnHidden(exe, args, opts = {}) {
  const p = spawn(exe, args, {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    ...opts
  });
  p.unref();
  return p;
}

function startServer() {
  const nodeExe = process.execPath;
  const out = join(DATA, 'server.log');
  try {
    spawnHidden('cmd.exe', ['/c', 'chcp 936 >nul & "' + nodeExe + '" server.mjs >> "' + out + '" 2>&1']);
  } catch {
    spawnHidden(nodeExe, ['server.mjs']);
  }
}

function startTunnel() {
  try { spawnHidden('wscript.exe', [join(ROOT, 'tools', 'phone-bg.vbs')]); }
  catch { spawnHidden('cmd.exe', ['/c', join(ROOT, 'tools', 'phone-bg.cmd')]); }
}

function phoneUrl() {
  try { return String(JSON.parse(readFileSync(PHONE_JSON, 'utf8')).url || '').replace(/\/+$/, ''); }
  catch { return ''; }
}

function tunnelProcessAlive() {
  try {
    const out = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { $_.CommandLine }"
    ], { encoding: 'utf8', timeout: 15000 });
    return /phone\.mjs/.test(out);
  } catch { return false; }
}

async function tick() {
  const s = state();
  let changed = false;

  /* ① 本机服务 */
  const localOk = await alive('http://127.0.0.1:' + PORT + '/api/info');
  if (!localOk) {
    log('本机服务不在 → 拉起');
    startServer();
    s.lastServer = Date.now();
    changed = true;
    await new Promise(r => setTimeout(r, 4000));
  }

  /* ② 隧道（进程在、地址也真的能通，才算好） */
  const url = phoneUrl();
  const procOk = tunnelProcessAlive();
  let webOk = false;
  if (url && procOk) webOk = await alive(url + '/api/info', 9000);

  if (!procOk || (url && !webOk)) {
    const last = Number(s.lastTunnel || 0) || 0;
    const wait = 3 * 60 * 1000;
    if (Date.now() - last > wait) {
      log((procOk ? '隧道进程在但地址不通（' + url + '）' : '隧道进程不在') + ' → 重开（地址会变，会自动发到线上入口）');
      /* 先把残留的隧道进程收掉，免得两个抢着写 phone.json */
      if (procOk) {
        try {
          execFileSync('powershell.exe', ['-NoProfile', '-Command',
            "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*phone.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
          ], { timeout: 15000 });
        } catch {}
        await new Promise(r => setTimeout(r, 1500));
      }
      startTunnel();
      s.lastTunnel = Date.now();
      changed = true;
    } else {
      log('隧道还没好，' + Math.ceil((wait - (Date.now() - last)) / 1000) + ' 秒后再试');
    }
  }

  if (changed) saveState(s);
  else if (!existsSync(STATE)) saveState(s);
}

if (!ONCE && othersRunning() > 0) {
  log('已经有一个看门狗在跑了，这个退出');
  process.exit(0);
}
try { writeFileSync(LOCK, String(process.pid), 'utf8'); } catch {}

log('看门狗醒了 · 每 30 秒看一眼（本机 ' + PORT + ' + 隧道）');
await tick();
if (ONCE) process.exit(0);

setInterval(() => { tick().catch(e => log('查的时候出错：' + ((e && e.message) || e))); }, 30000);
