// 生成 PWA 图标：米白纸底 + 五条线 + 一点朱砂
// 纯 Node，无第三方依赖
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '..', 'icons');
mkdirSync(OUT, { recursive: true });

const PAPER = [250, 248, 243];
const INK = [28, 27, 25];
const CIN = [178, 58, 47];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function draw(size, scaleContent = 1) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size / 512;
  const set = (x, y, [r, g, b], a = 1) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const br = buf[i], bg = buf[i + 1], bb = buf[i + 2];
    buf[i] = Math.round(br * (1 - a) + r * a);
    buf[i + 1] = Math.round(bg * (1 - a) + g * a);
    buf[i + 2] = Math.round(bb * (1 - a) + b * a);
    buf[i + 3] = 255;
  };
  // 底
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, PAPER, 1);

  const cx = 256, cy = 256;
  const T = (px, py) => [cx + (px - 256) * s * scaleContent, cy + (py - 256) * s * scaleContent];

  // 圆角边框（细）
  const r = 88, x0 = 88, x1 = 424, y0 = 88, y1 = 424;
  const strokeA = 0.9;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [px, py] = [(x - cx) / (s * scaleContent) + 256, (y - cy) / (s * scaleContent) + 256];
      // 判断是否贴近圆角矩形边界
      const inX = px >= x0 && px <= x1;
      const inY = py >= y0 && py <= y1;
      if (!inX || !inY) continue;
      const nearL = Math.abs(px - x0) < 1.4, nearR = Math.abs(px - x1) < 1.4;
      const nearT = Math.abs(py - y0) < 1.4, nearB = Math.abs(py - y1) < 1.4;
      const inCorner = (px < x0 + r || px > x1 - r) && (py < y0 + r || py > y1 - r);
      if (inCorner) continue;
      if (nearL || nearR || nearT || nearB) set(x, y, INK, 0.10 * strokeA);
    }
  }

  // 五条线
  const rows = [
    { y: 186, len: 138, frac: 1.0 },
    { y: 232, len: 96, frac: 1.0 },
    { y: 278, len: 176, frac: 0.62 },
    { y: 324, len: 118, frac: 1.0 },
    { y: 370, len: 74, frac: 1.0 }
  ];
  const dotX = 158, lineX = 178;

  rows.forEach((row, idx) => {
    const isCin = idx === 2;
    const col = isCin ? CIN : INK;
    // 圆点
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = (x - cx) / (s * scaleContent) + 256;
        const py = (y - cy) / (s * scaleContent) + 256;
        const d = Math.hypot(px - dotX, py - row.y);
        if (d < 6.2) set(x, y, col, 1);
      }
    }
    // 横线
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = (x - cx) / (s * scaleContent) + 256;
        const py = (y - cy) / (s * scaleContent) + 256;
        if (px >= lineX && px <= lineX + row.len && Math.abs(py - row.y) < 1.7) {
          set(x, y, col, isCin ? 0.95 : 0.30);
        }
      }
    }
  });

  return png(size, size, buf);
}

writeFileSync(join(OUT, 'icon-192.png'), draw(192));
writeFileSync(join(OUT, 'icon-512.png'), draw(512));
writeFileSync(join(OUT, 'maskable-512.png'), draw(512, 0.74));
console.log('icons written');
