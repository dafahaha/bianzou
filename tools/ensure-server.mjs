/* 只做一件事：确保 http://127.0.0.1:5173 已经在跑。
   在跑 → 立刻退 0；没在跑 → 后台把 server.mjs 拉起来（不弹窗），等到能访问再退 0。
   这样桌面快捷方式每次双击都很快，也不会开出一堆重复的服务进程。 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const URL0 = 'http://127.0.0.1:5173/';

async function up() {
  try {
    const r = await fetch(URL0, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

if (await up()) process.exit(0);

const child = spawn(process.execPath, [join(ROOT, 'server.mjs')], {
  cwd: ROOT,
  detached: true,
  stdio: 'ignore',
  windowsHide: true
});
child.unref();

for (let i = 0; i < 40; i++) {
  await new Promise(r => setTimeout(r, 250));
  if (await up()) process.exit(0);
}
process.exit(1);
