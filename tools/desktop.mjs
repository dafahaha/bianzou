/* 把「变奏」变成桌面应用：
     1) 生成图标 icons/bianzou.ico
     2) 生成无黑框的启动器 tools/launch.vbs（先确保服务在跑，再用 Edge 的应用窗口打开）
     3) 桌面 / 开始菜单各放一个「变奏」快捷方式
     4) 另给一个「变奏 · 手机」快捷方式，双击就出二维码

   用法：
     node tools/desktop.mjs             装（可重复执行，覆盖旧的）
     node tools/desktop.mjs --startup   顺带开机自启（登录后服务静默起来）
     node tools/desktop.mjs --remove    把快捷方式收回去（不动数据）
*/
import { existsSync, writeFileSync, unlinkSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const wantStartup = args.includes('--startup');
const wantRemove = args.includes('--remove');

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
].find(p => existsSync(p));

const DESKTOP = join(homedir(), 'Desktop');
const STARTMENU = join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
const STARTUP = join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');

const LNK_APP = join(DESKTOP, '变奏.lnk');
const LNK_PHONE = join(DESKTOP, '变奏 · 手机.lnk');
const LNK_MENU = join(STARTMENU, '变奏.lnk');
const LNK_BOOT = join(STARTUP, '变奏服务.lnk');

function ps(script) {
  return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
}

function makeLink(lnk, target, linkArgs, icon, desc) {
  const q = s => "'" + String(s).replace(/'/g, "''") + "'";
  const dir = dirname(lnk);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  ps(`
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut(${q(lnk)});
    $s.TargetPath = ${q(target)};
    $s.Arguments = ${q(linkArgs || '')};
    $s.WorkingDirectory = ${q(ROOT)};
    ${icon ? `$s.IconLocation = ${q(icon)};` : ''}
    $s.Description = ${q(desc || '变奏')};
    $s.WindowStyle = 1;
    $s.Save();
  `);
}

if (wantRemove) {
  for (const f of [LNK_APP, LNK_PHONE, LNK_MENU, LNK_BOOT]) {
    if (existsSync(f)) { unlinkSync(f); console.log('删掉 ' + f); }
  }
  console.log('快捷方式收回了，数据和服务都没动。');
  process.exit(0);
}

/* 1. 图标 */
if (!existsSync(join(ROOT, 'icons', 'bianzou.ico'))) {
  execFileSync(process.execPath, [join(ROOT, 'tools', 'make-ico.mjs')], { cwd: ROOT, stdio: 'inherit' });
}
const ICO = join(ROOT, 'icons', 'bianzou.ico');

/* 2. 启动器：VBS 只负责「隐藏窗口跑 open.ps1」，真正逻辑在 tools/open.ps1
      （以前把逻辑写在 VBS 里，AppActivate 按标题模糊匹配 + cmd 探 node 会闪黑框，踩过坑） */
const nodeNow = process.execPath;
const vbs = `' 变奏 · 启动器（由 tools/desktop.mjs 生成，可随时重新生成）
Option Explicit
Dim sh
Set sh = CreateObject("WScript.Shell")
' 逻辑都在 tools\\open.ps1：确保服务在跑 → 已有窗口就切过去 → 否则打开一个窗口
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""${ROOT}\\tools\\open.ps1"" -Root ""${ROOT}""", 0, False
`;
/* WSH 默认按系统 ANSI 读 .vbs，中文会变成乱码并直接语法报错 —— 必须写成 UTF-16LE + BOM */
const writeVbs = (file, text) => {
  writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
};
writeVbs(join(ROOT, 'tools', 'launch.vbs'), vbs);

/* 开机自启只起服务，不开窗口 */
const vbsService = `' 变奏 · 只起服务（由 tools/desktop.mjs 生成）
Option Explicit
Dim sh
Set sh = CreateObject("WScript.Shell")
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""${ROOT}\\tools\\open.ps1"" -Root ""${ROOT}"" -ServiceOnly", 0, False
`;
writeVbs(join(ROOT, 'tools', 'service.vbs'), vbsService);

/* 手机：要看到二维码，所以留一个控制台窗口 */
const vbsPhone = `Option Explicit
Dim sh, root
Set sh = CreateObject("WScript.Shell")
root = "${ROOT}"
sh.Run "cmd /k title 变奏 · 手机部署 && cd /d """ & root & """ && ""${nodeNow}"" tools\\phone.mjs", 1, False
`;
writeVbs(join(ROOT, 'tools', 'launch-phone.vbs'), vbsPhone);

/* 3. 快捷方式 */
const wscript = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe');
makeLink(LNK_APP, wscript, `"${join(ROOT, 'tools', 'launch.vbs')}"`, ICO, '变奏 · 便签式日程');
makeLink(LNK_MENU, wscript, `"${join(ROOT, 'tools', 'launch.vbs')}"`, ICO, '变奏');
makeLink(LNK_PHONE, wscript, `"${join(ROOT, 'tools', 'launch-phone.vbs')}"`, ICO, '变奏 · 手机部署（出二维码）');

if (wantStartup) makeLink(LNK_BOOT, wscript, `"${join(ROOT, 'tools', 'service.vbs')}"`, ICO, '变奏 · 登录时静默起服务');

console.log('');
console.log('  装好了。');
console.log('  桌面        「变奏」            双击 = 确保服务在跑 → 打开变奏（已开着就切过去）');
console.log('  桌面        「变奏 · 手机」      双击 = 起隧道、出二维码，手机扫一下装到主屏');
console.log('  开始菜单    「变奏」');
if (wantStartup) console.log('  开机自启    已开（登录后服务静默起来，双击图标秒开）');
console.log('');
console.log('  想钉到任务栏：启动「变奏」后，在任务栏图标上右键 → 固定到任务栏。');
console.log('  不想要了：node tools/desktop.mjs --remove');
console.log('');
