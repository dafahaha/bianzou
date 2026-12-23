/* 把 icons/icon-192.png 包成一个 .ico，给 Windows 快捷方式用。
   ICO 允许直接塞 PNG（Vista 以后都认），不用另装图形库。 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(ROOT, 'icons', 'icon-192.png');
const out = join(ROOT, 'icons', 'bianzou.ico');
if (!existsSync(src)) { console.error('缺 icons/icon-192.png'); process.exit(1); }

const png = readFileSync(src);
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);   // reserved
header.writeUInt16LE(1, 2);   // type = icon
header.writeUInt16LE(1, 4);   // 1 张图

const e = Buffer.alloc(16);
e[0] = 192 % 256;             // width
e[1] = 192 % 256;             // height
e[2] = 0;                     // palette
e[3] = 0;                     // reserved
e.writeUInt16LE(1, 4);        // color planes
e.writeUInt16LE(32, 6);       // bpp
e.writeUInt32LE(png.length, 8);
e.writeUInt32LE(22, 12);      // 数据偏移 = 6 + 16

writeFileSync(out, Buffer.concat([header, e, png]));
console.log('已生成 ' + out + '（' + png.length + ' 字节）');
