/* 变奏 · 二维码（纯 JS，零依赖）
   只做一件事：把一段文本（手机要打开的地址）变成一个点阵，够终端画、够存成 PNG。

   支持：字节模式、纠错等级 L/M/Q/H 里常用的 L 与 M、版本 1–10（约 270 字节以内）。
   不支持的：汉字模式、结构化追加、ECI —— 手机地址用不上。

   用法：
     import { matrix, renderText, toPNG } from './qr.js';
     const m = matrix('https://xxx.trycloudflare.com');   // { size, get(x,y) }
     console.log(renderText(m));                          // 终端里画成点阵
     const png = toPNG(m, 8);                             // Buffer，可直接写文件
*/

/* ── GF(256)：Reed–Solomon 用的有限域 ── */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(function buildGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;      /* x^8 + x^4 + x^3 + x^2 + 1 */
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function mul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function genPoly(n) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) {
      next[j] ^= g[j];
      next[j + 1] ^= mul(g[j], EXP[i]);
    }
    g = next;
  }
  return g;
}

function rsRemainder(data, ecLen) {
  const g = genPoly(ecLen);
  const res = new Array(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ res[0];
    res.shift();
    res.push(0);
    for (let i = 0; i < ecLen; i++) res[i] ^= mul(g[i + 1], factor);
  }
  return res;
}

/* ── 每个版本 / 纠错等级的块结构 ──
   [每块纠错码字数, 组1块数, 组1数据码字数, 组2块数, 组2数据码字数] */
const BLOCKS = {
  L: {
    1: [7, 1, 19, 0, 0], 2: [10, 1, 34, 0, 0], 3: [15, 1, 55, 0, 0],
    4: [20, 1, 80, 0, 0], 5: [26, 1, 108, 0, 0], 6: [18, 2, 68, 0, 0],
    7: [20, 2, 78, 0, 0], 8: [24, 2, 97, 0, 0], 9: [30, 2, 116, 0, 0],
    10: [18, 2, 68, 2, 69]
  },
  M: {
    1: [10, 1, 16, 0, 0], 2: [16, 1, 28, 0, 0], 3: [26, 1, 44, 0, 0],
    4: [18, 2, 32, 0, 0], 5: [24, 2, 43, 0, 0], 6: [16, 4, 27, 0, 0],
    7: [18, 4, 31, 0, 0], 8: [22, 2, 38, 2, 39], 9: [22, 3, 36, 2, 37],
    10: [26, 4, 43, 1, 44]
  }
};

/* 纠错等级在格式信息里的两位编码 */
const ECC_BITS = { L: 1, M: 0, Q: 3, H: 2 };

/* 对齐图形的中心坐标（版本 1–10） */
const ALIGN = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
  6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]
};

function dataCodewords(ver, ecc) {
  const [ec, b1, d1, b2, d2] = BLOCKS[ecc][ver];
  const data = b1 * d1 + b2 * d2;
  const total = data + ec * (b1 + b2);
  return { ec, b1, d1, b2, d2, data, total };
}

function utf8Bytes(str) {
  return Array.from(Buffer.from(String(str), 'utf8'));
}

function pickVersion(len, ecc) {
  for (let v = 1; v <= 10; v++) {
    const { data } = dataCodewords(v, ecc);
    const header = 4 + (v <= 9 ? 8 : 16);
    if (len * 8 + header <= data * 8) return v;
  }
  throw new Error('内容太长，二维码版本 10 也放不下（约 270 字节以内）');
}

/* ── 把数据切成块、算纠错、再交织 ── */
function buildCodewords(bytes, ver, ecc) {
  const { ec, b1, d1, b2, d2, data } = dataCodewords(ver, ecc);
  const all = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) all.push((val >>> i) & 1); };

  pushBits(0b0100, 4);
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  /* 终止符 + 补齐到整字节 */
  const cap = data * 8;
  for (let i = 0; i < 4 && all.length < cap; i++) all.push(0);
  while (all.length % 8) all.push(0);

  const cw = [];
  for (let i = 0; i < all.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | all[i + j];
    cw.push(v);
  }
  const pads = [0xec, 0x11];
  for (let i = 0; cw.length < data; i++) cw.push(pads[i % 2]);

  const blocks = [];
  let p = 0;
  for (let i = 0; i < b1; i++) { blocks.push(cw.slice(p, p + d1)); p += d1; }
  for (let i = 0; i < b2; i++) { blocks.push(cw.slice(p, p + d2)); p += d2; }

  const ecBlocks = blocks.map(b => rsRemainder(b, ec));
  const out = [];
  const maxData = Math.max(...blocks.map(b => b.length));
  for (let i = 0; i < maxData; i++) {
    for (const b of blocks) if (i < b.length) out.push(b[i]);
  }
  for (let i = 0; i < ec; i++) {
    for (const b of ecBlocks) out.push(b[i]);
  }
  return out;
}

/* ── 点阵 ── */
function newGrid(size) {
  const m = [];
  for (let y = 0; y < size; y++) m.push(new Array(size).fill(null));   /* null = 还没定 */
  return m;
}

function placeFinder(m, x0, y0) {
  for (let dy = -1; dy <= 7; dy++) {
    for (let dx = -1; dx <= 7; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || y >= m.length || x >= m.length) continue;
      const dark = (dx >= 0 && dx <= 6 && (dy === 0 || dy === 6)) ||
        (dy >= 0 && dy <= 6 && (dx === 0 || dx === 6)) ||
        (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4);
      m[y][x] = dark ? 1 : 0;
    }
  }
}

function placeAlign(m, cx, cy) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const dark = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
      m[cy + dy][cx + dx] = dark ? 1 : 0;
    }
  }
}

function bchFormat(data) {           /* 15 位格式信息，多项式 0x537 */
  let d = data << 10;
  while (Math.floor(Math.log2(d)) >= 10) d ^= 0x537 << (Math.floor(Math.log2(d)) - 10);
  return ((data << 10) | d) ^ 0x5412;
}

function bchVersion(ver) {           /* 18 位版本信息，多项式 0x1f25 */
  let d = ver << 12;
  while (Math.floor(Math.log2(d)) >= 12) d ^= 0x1f25 << (Math.floor(Math.log2(d)) - 12);
  return (ver << 12) | d;
}

function maskFn(k, x, y) {
  switch (k) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return false;
  }
}

function makeMatrix(text, ecc) {
  const bytes = utf8Bytes(text);
  const ver = pickVersion(bytes.length, ecc);
  const size = ver * 4 + 17;
  const m = newGrid(size);
  const fixed = newGrid(size);       /* true = 功能图形，不能被数据覆盖 */

  const mark = (x, y) => { fixed[y][x] = 1; };
  placeFinder(m, 0, 0); placeFinder(m, size - 7, 0); placeFinder(m, 0, size - 7);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const inFinder = (x <= 7 && y <= 7) || (x >= size - 8 && y <= 7) || (x <= 7 && y >= size - 8);
    if (inFinder && m[y][x] !== null) mark(x, y);
  }

  /* 定位线 */
  for (let i = 8; i < size - 8; i++) {
    const v = i % 2 === 0 ? 1 : 0;
    m[6][i] = v; mark(i, 6);
    m[i][6] = v; mark(6, i);
  }

  /* 对齐图形：跳过和三个角定位图形重合的位置 */
  for (const cy of ALIGN[ver]) {
    for (const cx of ALIGN[ver]) {
      const corner = (cx <= 8 && cy <= 8) || (cx >= size - 9 && cy <= 8) || (cx <= 8 && cy >= size - 9);
      if (corner) continue;
      placeAlign(m, cx, cy);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(cx + dx, cy + dy);
    }
  }

  /* 深色模块 + 预留格式信息 */
  m[size - 8][8] = 1; mark(8, size - 8);
  for (let i = 0; i < 9; i++) {
    if (m[8][i] === null) { m[8][i] = 0; mark(i, 8); }
    if (m[i][8] === null) { m[i][8] = 0; mark(8, i); }
  }
  for (let i = 0; i < 8; i++) {
    if (m[8][size - 1 - i] === null) { m[8][size - 1 - i] = 0; mark(size - 1 - i, 8); }
    if (m[size - 1 - i][8] === null) { m[size - 1 - i][8] = 0; mark(8, size - 1 - i); }
  }

  /* 版本信息（v7 以上） */
  if (ver >= 7) {
    const vb = bchVersion(ver);
    for (let i = 0; i < 18; i++) {
      const bit = (vb >>> i) & 1;
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      m[b][a] = bit; mark(a, b);
      m[a][b] = bit; mark(b, a);
    }
  }

  /* 数据位流 */
  const cw = buildCodewords(bytes, ver, ecc);
  const bits = [];
  for (const b of cw) for (let i = 7; i >= 0; i--) bits.push((b >>> i) & 1);

  /* 之字形填格 */
  let idx = 0, up = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (let k = 0; k < 2; k++) {
        const x = right - k;
        if (fixed[y][x]) continue;
        m[y][x] = idx < bits.length ? bits[idx++] : 0;
      }
    }
    up = !up;
  }

  /* 挑一个罚分最低的掩模 */
  let best = null, bestPenalty = Infinity, bestK = 0;
  for (let k = 0; k < 8; k++) {
    const cand = m.map(r => r.slice());
    applyMask(cand, fixed, k);
    drawFormat(cand, size, ecc, k);
    const p = penalty(cand);
    if (p < bestPenalty) { bestPenalty = p; best = cand; bestK = k; }
  }

  return {
    size,
    version: ver,
    ecc,
    mask: bestK,
    get: (x, y) => best[y][x] === 1
  };
}

function applyMask(m, fixed, k) {
  for (let y = 0; y < m.length; y++) {
    for (let x = 0; x < m.length; x++) {
      if (fixed[y][x]) continue;
      if (maskFn(k, x, y)) m[y][x] ^= 1;
    }
  }
}

function drawFormat(m, size, ecc, k) {
  const data = (ECC_BITS[ecc] << 3) | k;
  const bits = bchFormat(data);
  const bit = i => ((bits >>> i) & 1) === 1;

  /* 竖着贴在左上角那一份（x=8 那一列，从最低位往上） */
  for (let i = 0; i <= 5; i++) m[i][8] = bit(i) ? 1 : 0;
  m[7][8] = bit(6) ? 1 : 0;
  m[8][8] = bit(7) ? 1 : 0;
  m[8][7] = bit(8) ? 1 : 0;
  for (let i = 9; i <= 14; i++) m[8][14 - i] = bit(i) ? 1 : 0;

  /* 横着铺在上下两边那一份 */
  for (let i = 0; i <= 7; i++) m[8][size - 1 - i] = bit(i) ? 1 : 0;
  for (let i = 8; i <= 14; i++) m[size - 15 + i][8] = bit(i) ? 1 : 0;
  m[size - 8][8] = 1;   /* 深色模块 */
}

/* 罚分规则（扫描器好不好认，全看这个） */
function penalty(m) {
  const size = m.length;
  let score = 0;

  /* 规则 1：同色连成 5 个以上 */
  const line1 = arr => {
    let s = 0, run = 1;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === arr[i - 1]) {
        run++;
        if (run === 5) s += 3; else if (run > 5) s += 1;
      } else run = 1;
    }
    return s;
  };
  for (let y = 0; y < size; y++) score += line1(m[y]);
  for (let x = 0; x < size; x++) score += line1(m.map(r => r[x]));

  /* 规则 2：2×2 同色块 */
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
    }
  }

  /* 规则 3：像定位图形的 1:1:3:1:1 */
  const pat = [1, 0, 1, 1, 1, 0, 1];
  const hit = arr => {
    let s = 0;
    for (let i = 0; i + 7 <= arr.length; i++) {
      let ok = true;
      for (let j = 0; j < 7; j++) if (arr[i + j] !== pat[j]) { ok = false; break; }
      if (!ok) continue;
      const before = arr.slice(Math.max(0, i - 4), i).every(v => v === 0);
      const after = arr.slice(i + 7, i + 11).every(v => v === 0);
      if (before || after) s += 40;
    }
    return s;
  };
  for (let y = 0; y < size; y++) score += hit(m[y]);
  for (let x = 0; x < size; x++) score += hit(m.map(r => r[x]));

  /* 规则 4：黑白比例偏离 50% */
  let dark = 0;
  for (const row of m) for (const v of row) if (v) dark++;
  const pct = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

/* ── 对外：矩阵 ── */
export function matrix(text, opts = {}) {
  const ecc = (opts.ecc || 'L').toUpperCase();
  if (!BLOCKS[ecc]) throw new Error('只支持 L / M 两种纠错等级');
  const q = makeMatrix(text, ecc);
  q.text = String(text);
  return q;
}

/* ── 终端里画：两个模块一行，用半块字符，白底黑点 ── */
export function renderText(q, opts = {}) {
  const quiet = opts.quiet == null ? 2 : opts.quiet;
  const n = q.size + quiet * 2;
  const on = (x, y) => {
    const gx = x - quiet, gy = y - quiet;
    if (gx < 0 || gy < 0 || gx >= q.size || gy >= q.size) return false;
    return q.get(gx, gy);
  };
  const rows = [];
  for (let y = 0; y < n; y += 2) {
    let line = '';
    for (let x = 0; x < n; x++) {
      const top = on(x, y), bot = y + 1 < n ? on(x, y + 1) : false;
      line += top && bot ? '█' : top ? '▀' : bot ? '▄' : ' ';
    }
    rows.push(line);
  }
  return rows.join('\n');
}

/* ── 存成 PNG（自己写 zlib 段，不引依赖）── */
export function toPNG(q, scale = 8, opts = {}) {
  const quiet = opts.quiet == null ? 4 : opts.quiet;
  const n = q.size + quiet * 2;
  const w = n * scale;
  const raw = Buffer.alloc((w * 3 + 1) * w, 0);
  for (let y = 0; y < w; y++) {
    const rowStart = y * (w * 3 + 1);
    raw[rowStart] = 0;                 /* filter: none */
    const gy = Math.floor(y / scale) - quiet;
    for (let x = 0; x < w; x++) {
      const gx = Math.floor(x / scale) - quiet;
      const dark = gx >= 0 && gy >= 0 && gx < q.size && gy < q.size && q.get(gx, gy);
      const v = dark ? 0x1c : 0xfa;
      const p = rowStart + 1 + x * 3;
      raw[p] = v; raw[p + 1] = dark ? 0x1b : 0xf8; raw[p + 2] = dark ? 0x19 : 0xf3;
    }
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(w, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

import zlib from 'node:zlib';

let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Int32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[i] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c ^ -1;
}
