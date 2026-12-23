/* 把「现在隧道是什么地址」发到线上那个永久入口（GitHub Pages 的 tunnel.json）

   为什么要有这个：隧道每次重开域名都会变，手机上的壳如果写死地址，
   换一次就得手动改一次。让壳每次打开先读同目录的 tunnel.json，
   就知道家里这台机器此刻在哪 —— 手机上永远不用改地址。

   只改这一个文件，走 Git Data API（这台机器到 github.com:443 不通，api.github.com 通）。

   用法：
     node tools/publish-tunnel.mjs           # 读 data/phone.json 发上去
     node tools/publish-tunnel.mjs <url>     # 指定地址
     node tools/publish-tunnel.mjs --dry     # 只看要发什么
*/
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..';
const OWNER = 'dafahaha';
const REPO = 'bianzou';
const BRANCH = 'main';
const FILE = 'tunnel.json';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const given = args.find(a => /^https?:\/\//i.test(a));

/* ── 现在该是多少 ── */
let url = '';
let mode = '';
if (given) {
  url = given.trim().replace(/\/+$/, '');
  mode = 'tunnel';
} else {
  try {
    const j = JSON.parse(readFileSync(join(ROOT, 'data', 'phone.json'), 'utf8'));
    url = String(j.url || '').trim().replace(/\/+$/, '');
    mode = j.mode || '';
  } catch {}
}
if (!url) {
  console.log('没有可发的地址（data/phone.json 里是空的）');
  process.exit(1);
}

const body = JSON.stringify({ url, mode, at: new Date().toISOString() }, null, 2) + '\n';
console.log('要发：' + FILE + ' → ' + url);
if (dry) { console.log(body); process.exit(0); }

/* 本地也留一份，deploy-pages 整目录推的时候不会把它漏掉 */
try { writeFileSync(join(ROOT, FILE), body, 'utf8'); } catch {}

const token = (process.env.GH_TOKEN || execSync('gh auth token', { encoding: 'utf8' })).trim();
const api = async (path, method, payload) => {
  const res = await fetch('https://api.github.com' + path, {
    method: method || 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'bianzou-tunnel',
      'Content-Type': 'application/json'
    },
    body: payload ? JSON.stringify(payload) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(method + ' ' + path + ' → ' + res.status + ' ' + ((data && data.message) || ''));
  return data;
};

try {
  const ref = await api('/repos/' + OWNER + '/' + REPO + '/git/ref/heads/' + BRANCH);
  const head = await api('/repos/' + OWNER + '/' + REPO + '/git/commits/' + ref.object.sha);

  /* 内容没变就别提交，免得一天几十个空提交 */
  try {
    const cur = await api('/repos/' + OWNER + '/' + REPO + '/contents/' + FILE + '?ref=' + BRANCH);
    const old = Buffer.from(cur.content || '', 'base64').toString('utf8');
    const a = JSON.parse(old), b = JSON.parse(body);
    if (a && b && a.url === b.url) { console.log('线上已经是这个地址，不用动'); process.exit(0); }
  } catch {}

  const blob = await api('/repos/' + OWNER + '/' + REPO + '/git/blobs', 'POST', {
    content: body, encoding: 'utf8'
  });
  const tree = await api('/repos/' + OWNER + '/' + REPO + '/git/trees', 'POST', {
    base_tree: head.tree.sha,
    tree: [{ path: FILE, mode: '100644', type: 'blob', sha: blob.sha }]
  });
  const commit = await api('/repos/' + OWNER + '/' + REPO + '/git/commits', 'POST', {
    message: 'tunnel: ' + url,
    tree: tree.sha,
    parents: [ref.object.sha]
  });
  await api('/repos/' + OWNER + '/' + REPO + '/git/refs/heads/' + BRANCH, 'PATCH', { sha: commit.sha, force: false });
  console.log('已发到线上 · commit ' + commit.sha.slice(0, 7) + '（Pages 大概 30 秒后生效）');
} catch (e) {
  console.log('发不上去：' + ((e && e.message) || e));
  process.exit(1);
}
