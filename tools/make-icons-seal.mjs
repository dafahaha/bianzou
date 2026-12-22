/* 生成 PWA 图标（v16 版）：米白纸 + 一枚白文朱印「变奏」
   用法：node tools/make-icons-seal.mjs
   不装依赖：把 SVG 写成一张页面，借 Edge 的 headless 截图渲成 PNG。 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { join, resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = join(resolve(process.cwd()), 'icons');
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

function svg(size, maskable) {
  const s = 100;
  const pad = maskable ? 11 : (size > 256 ? 15 : 13);
  const radius = maskable ? 0 : (size > 256 ? 7 : 6);
  const fs = size > 256 ? 29 : 30;
  const dx = fs * 0.39;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${size}" height="${size}">
  <defs>
    <filter id="rough" x="-12%" y="-12%" width="124%" height="124%">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="7" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="1.0" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.62" numOctaves="4" seed="3"/>
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.13"/></feComponentTransfer>
    </filter>
    <mask id="eat">
      <rect width="${s}" height="${s}" fill="#fff"/>
      <rect width="${s}" height="${s}" filter="url(#grain)" fill="#fff"/>
    </mask>
  </defs>
  <rect width="${s}" height="${s}" fill="#FAF8F3"/>
  <rect width="${s}" height="${s}" filter="url(#grain)" opacity="0.55"/>
  <g filter="url(#rough)" mask="url(#eat)">
    <rect x="${pad}" y="${pad}" width="${s - pad * 2}" height="${s - pad * 2}" rx="${radius}" fill="#B23A2F"/>
    <rect x="${pad + 3.4}" y="${pad + 3.4}" width="${s - pad * 2 - 6.8}" height="${s - pad * 2 - 6.8}"
          fill="none" stroke="#FAF8F3" stroke-width="0.65" opacity="0.5"/>
    <g fill="#FAF8F3" font-family="Songti SC, Noto Serif SC, Source Han Serif SC, SimSun, serif"
       font-weight="600" text-anchor="middle">
      <text x="${s / 2 - dx}" y="${s / 2 + fs * 0.36}" font-size="${fs}">变</text>
      <text x="${s / 2 + dx}" y="${s / 2 + fs * 0.36}" font-size="${fs}">奏</text>
    </g>
  </g>
</svg>`;
}

async function shoot(size, file, maskable) {
  const html = `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;padding:0;background:#FAF8F3;overflow:hidden}svg{display:block}</style>${svg(size, maskable)}`;
  const page = join(OUT, '_icon-tmp.html');
  writeFileSync(page, html, 'utf8');
  const png = join(OUT, file);
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--window-size=${size},${size}`,
    `--screenshot=${png}`,
    '--virtual-time-budget=1500',
    'file:///' + page.replace(/\\/g, '/')
  ];
  await new Promise(res => {
    const c = spawn(EDGE, args, { stdio: 'ignore' });
    c.on('exit', res);
  });
  await sleep(100);
  return png;
}

for (const [size, file] of [[512, 'icon-512.png'], [192, 'icon-192.png'], [180, 'apple-touch-icon.png'], [64, 'favicon-64.png']]) {
  await shoot(size, file, false);
  console.log('✓ ' + file + '  ' + size + '×' + size);
}
await shoot(512, 'maskable-512.png', true);
console.log('✓ maskable-512.png  512×512（安全区内）');
