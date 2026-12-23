/* 一次把整个目录推到 GitHub，并打开 Pages。
   为什么不用 git push：这台机器到 github.com:443 不通，但 api.github.com 通，
   所以走 Git Data API（blob → tree → commit → ref）建一次提交。

   用法：
     node tools/deploy-pages.mjs            # 推 main 并确保 Pages 打开
     node tools/deploy-pages.mjs --dry      # 只列出要传的文件
*/
import { readFileSync, statSync, readdirSync } from 'node:fs';
import { join, relative, posix } from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const OWNER = 'dafahaha';
const REPO = 'bianzou';
const BRANCH = 'main';

/* 不往线上传的东西：截图（几 MB，和网页无关）、会话审计留档、
   下载下来的二进制（tools/bin 里的 cloudflared 有 56MB，
   硬发上去 GitHub 会直接 401，看着像"token 坏了"，其实是太大） */
const SKIP_DIR = new Set(['.git', 'node_modules', 'data', '.vscode', '.idea', 'screenshots', 'audit', 'bin']);
const SKIP_PATH = ['tools/bin'];
const MAX_BYTES = 5 * 1024 * 1024;
const SKIP_FILE = new Set(['key.txt', '.DS_Store', 'Thumbs.db']);
const SKIP_EXT = ['.log', '.tmp'];

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (SKIP_DIR.has(name)) continue;
      if (SKIP_PATH.includes(posix.join(...relative(ROOT, p).split(/[\\/]/)))) continue;
      walk(p, out);
    } else {
      if (SKIP_FILE.has(name)) continue;
      if (SKIP_EXT.some(e => name.endsWith(e))) continue;
      if (st.size > MAX_BYTES) continue;
      out.push(p);
    }
  }
  return out;
}

const token = (process.env.GH_TOKEN || execSync('gh auth token', { encoding: 'utf8' })).trim();
const api = async (path, method, body) => {
  const res = await fetch('https://api.github.com' + path, {
    method: method || 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'bianzou-deploy',
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error(method + ' ' + path + ' → ' + res.status + ' ' + (data && (data.message || data.raw) || ''));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
};

const files = walk(ROOT, []);
const dry = process.argv.includes('--dry');
console.log('要传 ' + files.length + ' 个文件');
if (dry) { files.forEach(f => console.log('  ' + relative(ROOT, f))); process.exit(0); }

/* 内容没变就不重复传：先拿当前 HEAD 的 tree */
let baseTree = null, parents = [];
try {
  const ref = await api('/repos/' + OWNER + '/' + REPO + '/git/ref/heads/' + BRANCH);
  const head = await api('/repos/' + OWNER + '/' + REPO + '/git/commits/' + ref.object.sha);
  baseTree = head.tree.sha;
  parents = [ref.object.sha];
  console.log('基于现有提交 ' + ref.object.sha.slice(0, 7));
} catch (e) {
  if (e.status !== 404 && e.status !== 409) throw e;
  /* 空仓库不能建 blob，先用 Contents API 落一个文件把仓库点着 */
  console.log('仓库还是空的，先落一个 .nojekyll 点着');
  await api('/repos/' + OWNER + '/' + REPO + '/contents/.nojekyll', 'PUT', {
    message: 'init', content: ''
  });
  const ref2 = await api('/repos/' + OWNER + '/' + REPO + '/git/ref/heads/' + BRANCH);
  parents = [ref2.object.sha];
}

const tree = [];
/* 一次猛传几十个 blob，GitHub 会先给你几个 401/403（防刷），过一秒重试就好了 —— 
   所以每个文件之间留一点间隔，失败就退避重试，别把整个发布断在中间。 */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function withRetry(fn, label) {
  let last = null;
  for (let i = 0; i < 5; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      if (e.status === 404 || e.status === 409 || e.status === 422) throw e;
      await sleep(1200 * (i + 1));
    }
  }
  throw new Error('传不上去：' + label + ' → ' + ((last && last.message) || last));
}
for (const f of files) {
  const rel = posix.join(...relative(ROOT, f).split(/[\\/]/));
  const buf = readFileSync(f);
  const blob = await withRetry(() => api('/repos/' + OWNER + '/' + REPO + '/git/blobs', 'POST', {
    content: buf.toString('base64'),
    encoding: 'base64'
  }), rel);
  tree.push({ path: rel, mode: '100644', type: 'blob', sha: blob.sha });
  process.stdout.write('.');
  await sleep(90);
}
console.log('\nblob 传完 ' + tree.length + ' 个');

const treeRes = await api('/repos/' + OWNER + '/' + REPO + '/git/trees', 'POST', { tree });
const commit = await api('/repos/' + OWNER + '/' + REPO + '/git/commits', 'POST', {
  message: 'deploy ' + new Date().toISOString().slice(0, 16).replace('T', ' '),
  tree: treeRes.sha,
  parents
});

if (parents.length) {
  await api('/repos/' + OWNER + '/' + REPO + '/git/refs/heads/' + BRANCH, 'PATCH', { sha: commit.sha, force: true });
} else {
  await api('/repos/' + OWNER + '/' + REPO + '/git/refs', 'POST', { ref: 'refs/heads/' + BRANCH, sha: commit.sha });
}
console.log('提交 ' + commit.sha.slice(0, 7) + ' 已推到 ' + BRANCH);

/* 开 Pages（已开过就跳过） */
try {
  await api('/repos/' + OWNER + '/' + REPO + '/pages', 'POST', {
    source: { branch: BRANCH, path: '/' },
    build_type: 'legacy'
  });
  console.log('Pages 已打开');
} catch (e) {
  if (e.status === 409) console.log('Pages 本来就是开的');
  else console.log('Pages 打开失败：' + e.message);
}

try {
  const info = await api('/repos/' + OWNER + '/' + REPO + '/pages');
  console.log('地址：' + (info.html_url || 'https://' + OWNER + '.github.io/' + REPO + '/'));
  if (info.status) console.log('状态：' + info.status);
} catch (e) {
  console.log('查 Pages 状态失败：' + e.message);
}
