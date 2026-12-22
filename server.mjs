/* 变奏 · 本地服务
   1) 静态站点（PWA 需要 http 才能装和离线缓存）
   2) /api/ai 代理：把 DeepSeek 的 key 留在自己机器上，不写进网页

   用法：
     node server.mjs
   然后在同目录 key.txt 里写：
     第一行：DeepSeek API Key
     第二行（可选）：模型名，默认 deepseek-chat
   或者用环境变量：DEEPSEEK_KEY / DEEPSEEK_MODEL
*/
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createReadStream, existsSync as ex } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

async function readKey() {
  let key = process.env.DEEPSEEK_KEY || '';
  let model = process.env.DEEPSEEK_MODEL || '';
  const p = join(ROOT, 'key.txt');
  if (ex(p)) {
    const raw = (await readFile(p, 'utf8')).split(/\r?\n/).map(s => s.trim());
    if (!key && raw[0]) key = raw[0];
    if (!model && raw[1]) model = raw[1];
  }
  return { key, model: model || 'deepseek-chat' };
}

async function handleAI(req, res) {
  try {
    const { key, model } = await readKey();
    if (!key) {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '没有配置 DeepSeek Key。在项目根目录建 key.txt，第一行写 key。' }));
      return;
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');

    const payload = {
      model,
      temperature: 0.2,
      max_tokens: 1600,
      stream: false,
      messages: body.messages || []
    };

    const upstream = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + key
      },
      body: JSON.stringify(payload)
    });

    const text = await upstream.text();
    res.writeHead(upstream.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(text);
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: String(e && e.message || e) }));
  }
}

/* ── 同步：一份文档，谁的时间新用谁的 ──
   手机和电脑连同一个服务（家里 WiFi 就是这台电脑；以后放到云上一台小机器也一样） */
const DATA_DIR = join(ROOT, 'data');
const SYNC_FILE = join(DATA_DIR, 'sync.json');

async function readSync() {
  try {
    const raw = await readFile(SYNC_FILE, 'utf8');
    const p = JSON.parse(raw);
    if (p && p.doc) return p;
  } catch {}
  return null;
}

async function writeSync(obj) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(SYNC_FILE, JSON.stringify(obj), 'utf8');
}

async function handleSync(req, res) {
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method === 'GET') {
      const cur = await readSync();
      return send(200, cur ? { at: cur.at, doc: cur.doc } : { at: 0, doc: null });
    }
    if (req.method !== 'POST') return send(405, { error: 'Method Not Allowed' });

    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 8 * 1024 * 1024) { return send(413, { error: '数据太大了' }); }
      chunks.push(c);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const doc = body.doc;
    const at = Number(body.at) || 0;
    if (!doc || !Array.isArray(doc.entries)) return send(400, { error: '文档格式不对' });

    const cur = await readSync();
    if (!cur || at > (Number(cur.at) || 0)) {
      await writeSync({ at, doc, savedAt: new Date().toISOString(), device: body.device || '' });
      return send(200, { at, doc, wrote: true });
    }
    return send(200, { at: cur.at, doc: cur.doc, wrote: false });
  } catch (e) {
    return send(502, { error: String((e && e.message) || e) });
  }
}

/* ── 找出真正能连的那张网卡 ──
   VMware / Hyper-V / VirtualBox 的虚拟网卡也报 192.168.x.x，但手机连不上，先排掉 */
const VIRT = /vmware|virtualbox|vethernet|hyper-v|loopback|tailscale|zerotier|docker|wsl|tap|tun/i;

function lanIPs(nets) {
  const out = [];
  for (const [name, list] of Object.entries(nets || {})) {
    for (const n of list || []) {
      if (n.family !== 'IPv4' || n.internal) continue;
      if (VIRT.test(name)) continue;
      out.push({ name, address: n.address });
    }
  }
  if (!out.length) {
    for (const [name, list] of Object.entries(nets || {})) {
      for (const n of list || []) {
        if (n.family === 'IPv4' && !n.internal) out.push({ name, address: n.address });
      }
    }
  }
  return out;
}

function pickLan(ips) {
  const score = x => {
    if (/wi-?fi|wlan|无线/i.test(x.name)) return 3;
    if (/以太|ethernet/i.test(x.name)) return 2;
    if (/^192\.168\./.test(x.address)) return 1;
    return 0;
  };
  return ips.slice().sort((a, b) => score(b) - score(a))[0]?.address;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/sync') {
    await handleSync(req, res);
    return;
  }

  if (url.pathname === '/api/ai') {
    if (req.method !== 'POST') {
      res.writeHead(405); res.end('Method Not Allowed'); return;
    }
    await handleAI(req, res);
    return;
  }

  /* 手机该连哪个地址：把本机在局域网里的 IP 直接说出来，不用用户自己查 */
  if (url.pathname === '/api/info') {
    const nets2 = (await import('node:os')).networkInterfaces();
    const ips = lanIPs(nets2);
    const best = pickLan(ips) || '127.0.0.1';
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      port: PORT,
      ips: ips.map(x => x.address),
      phone: 'http://' + best + ':' + PORT,
      hasKey: Boolean(await readKey().then(k => k.key)),
      sync: true
    }));
    return;
  }

  let p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[\/\\])+/, '');
  if (p === '/' || p === '\\') p = '/index.html';
  const file = join(ROOT, p);

  /* 这几样不许通过网页读走：key、同步存档、版本库、工具脚本里的临时件 */
  if (/^\/(?:key\.txt|data(?:\/|$)|\.git(?:\/|$)|\.env)/i.test(p.replace(/\\/g, '/'))) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403');
    return;
  }

  try {
    const s = await stat(file);
    if (s.isDirectory()) throw new Error('dir');
    res.writeHead(200, {
      'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Service-Worker-Allowed': '/'
    });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404');
  }
});

const nets = (await import('node:os')).networkInterfaces();
const addrs = lanIPs(nets).map(x => x.address + (x.name ? '  (' + x.name + ')' : ''));

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  变奏 已启动\n');
  console.log('  本机：  http://localhost:' + PORT);
  addrs.forEach(a => console.log('  手机：  http://' + a + ':' + PORT + '   （与电脑连同一 WiFi）'));
  console.log('\n  手机装成 App：Chrome 打开上面的手机地址 → 菜单 → 添加到主屏幕\n');
});
