/* ─────────────────────────────────────────────
   变奏 · 生成式美术系统「纸 · 墨 · 朱」
   纯 SVG 运行时生成：零素材、零依赖、离线可用
   - paper     手工纸纹（可平铺背景）
   - seal      今日之印（完成度驱动印泥浓淡）
   - motif     节奏序列墨点（规则缩略图）
   - blot      一滴墨（扩散动画首帧）
   - brushLine 手绘细分隔线
   - dayline   一日流水墨迹时间轴
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  /* ── 两套调色板：浅纸 / 暖黑纸 ── */
  var PAL = {
    light: {
      paper: '#FAF8F3', paper2: '#EAE2D2', ink: '#1C1B19',
      ink2: '#6B6862', ink3: '#A8A49C', rule: '#E6E1D7',
      cinnabar: '#B23A2F', cinnabarDeep: '#8C2A22'
    },
    dark: {
      paper: '#151413', paper2: '#2A2119', ink: '#EDE9E1',
      ink2: '#A8A49C', ink3: '#6B6862', rule: '#2E2B27',
      cinnabar: '#D65A47', cinnabarDeep: '#B23A2F'
    }
  };

  /* ── 确定性哈希（FNV-1a 32bit）：同一字符串永远同一套随机数 ── */
  function hashStr(str) {
    var h = 2166136261, i, c;
    str = String(str == null ? '' : str);
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      h ^= c;
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
  }

  /* ── mulberry32 伪随机：由种子展开，输出 0..1，不依赖 Math.random ── */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function pal(theme) { return theme === 'dark' ? PAL.dark : PAL.light; }

  /* SVG → 安全 data URI（# < > " 与空白必须转义，否则浏览器不认） */
  function toUri(svg) {
    return 'data:image/svg+xml;charset=utf-8,' + svg
      .replace(/%/g, '%25').replace(/</g, '%3C').replace(/>/g, '%3E')
      .replace(/#/g, '%23').replace(/"/g, '%22').replace(/\s/g, '%20');
  }

  function emptySvg(w, h) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"></svg>';
  }

  /* ═══════════════════════════ 1. 纸纹 ═══════════════════════════
     说明：SVG 作为背景图（image 上下文）时，滤镜 feTurbulence 与 mask
     在 Chromium 系不参与渲染，因此纸纹由「暖色径向晕染 + 确定性纤维场」
     直接烘成静态形状：零滤镜、可平铺、离线可用。 */
  var paperCache = {};

  function paper(theme, opts) {
    try {
      opts = opts || {};
      var key = (theme === 'dark' ? 'dark' : 'light') + '|' +
        (opts.grain == null ? '' : opts.grain) + '|' +
        (opts.stain == null ? '' : opts.stain);
      if (paperCache[key]) return paperCache[key];

      var P = pal(theme), S = 1024, dark = theme === 'dark';
      var grainK = clamp(opts.grain == null ? 1 : opts.grain, 0, 2);
      var stainK = clamp(opts.stain == null ? 1 : opts.stain, 0, 2);
      var r = rng(dark ? 20261222 : 12221990);

      /* 水渍：几团大尺度暖色径向晕染，位置内收、边缘渐隐，平铺不露接缝 */
      var blotches = [
        [0.30, 0.34, 0.40, 0.50], [0.70, 0.62, 0.44, 0.40],
        [0.58, 0.22, 0.34, 0.34], [0.22, 0.74, 0.38, 0.32]
      ];
      var defs = '', layers = [], i;
      for (i = 0; i < blotches.length; i++) {
        var b = blotches[i], g = 'g' + i;
        defs += '<radialGradient id="' + g + '" cx="' + b[0] + '" cy="' + b[1] + '" r="' + b[2] + '">' +
          '<stop offset="0" stop-color="' + P.paper2 + '" stop-opacity="' + (b[3] * stainK).toFixed(2) + '"/>' +
          '<stop offset="100%" stop-color="' + P.paper2 + '" stop-opacity="0"/></radialGradient>';
        layers.push('<rect width="' + S + '" height="' + S + '" fill="url(#' + g + ')"/>');
      }

      /* 纤维：确定性伪随机细短线与微粒，避开 tile 四边；
         透明度压到极低，实测正文对比度下降 ≤3%（见 docs/art-v16.md） */
      var fibers = [], margin = 36;
      var fCount = 80, dCount = 30;
      var fOp = (dark ? 0.016 : 0.015) * grainK;
      var dOp = (dark ? 0.018 : 0.018) * grainK;
      for (i = 0; i < fCount; i++) {
        var x = margin + r() * (S - margin * 2), y = margin + r() * (S - margin * 2);
        var a = r() * Math.PI, len = 4 + r() * 7;
        fibers.push('<line x1="' + x.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + (x + Math.cos(a) * len).toFixed(1) +
          '" y2="' + (y + Math.sin(a) * len).toFixed(1) + '" stroke="' + P.ink + '" stroke-width="0.5" opacity="' + fOp.toFixed(3) + '"/>');
      }
      for (i = 0; i < dCount; i++) {
        var dx = margin + r() * (S - margin * 2), dy = margin + r() * (S - margin * 2);
        fibers.push('<circle cx="' + dx.toFixed(1) + '" cy="' + dy.toFixed(1) + '" r="' + (0.6 + r() * 0.6).toFixed(1) +
          '" fill="' + P.ink + '" opacity="' + dOp.toFixed(3) + '"/>');
      }

      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + S + '" height="' + S + '" viewBox="0 0 ' + S + ' ' + S + '">' +
        '<defs>' + defs + '</defs>' +
        '<rect width="' + S + '" height="' + S + '" fill="' + P.paper + '"/>' +
        layers.join('') + fibers.join('') + '</svg>';

      var out = toUri(svg);
      paperCache[key] = out;
      return out;
    } catch (e) {
      /* 异常不外抛：退回纯色纸底 */
      return toUri('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="' + pal(theme).paper + '"/></svg>');
    }
  }

  /* ═══════════════════════════ 2. 今日之印 ═══════════════════════════ */
  function seal(dateStr, fill, opts) {
    try {
      opts = opts || {};
      fill = fill == null ? 1 : Number(fill);
      if (fill > 1) fill = fill / 100;          /* 兼容 0..100 百分数入参 */
      fill = clamp(fill, 0, 1);
      var P = pal(opts.theme);
      var size = opts.size || 64;
      var seed = hashStr(dateStr);
      var r = rng(seed);
      var M = 7, cell = (64 - M * 2) / 3;

      var parts = [];
      var i, c, col, row, cx, cy, v, t, op, rr;

      /* 边框：四条边各一段，手工刻印的粗细不匀与缺口由种子决定 */
      var sides = [[M, M, 64 - M, M], [64 - M, M, 64 - M, 64 - M], [64 - M, 64 - M, M, 64 - M], [M, 64 - M, M, M]];
      for (i = 0; i < 4; i++) {
        t = 0.12 + r() * 0.75;
        var bp = sides[i];
        var wob = (r() - 0.5) * 2.4;
        var sw = 2.0 + r() * 1.3;
        var bop = fill >= t ? 1 : (fill >= t - 0.22 ? (fill - (t - 0.22)) / 0.22 : 0);
        if (bop > 0.02) {
          parts.push('<line x1="' + (bp[0] + wob) + '" y1="' + (bp[1] - wob) + '" x2="' + (bp[2] - wob) + '" y2="' + (bp[3] + wob) +
            '" stroke="' + P.cinnabar + '" stroke-width="' + sw.toFixed(1) + '" stroke-linecap="square" opacity="' + (bop * 0.9).toFixed(2) + '"/>');
        }
      }

      /* 3×3 网格：横笔 / 竖笔 / 方块 / 空，似字非字的篆刻纹样 */
      for (c = 0; c < 9; c++) {
        col = c % 3; row = Math.floor(c / 3);
        cx = M + col * cell; cy = M + row * cell;
        v = r(); t = 0.1 + r() * 0.85;
        op = fill >= t ? 1 : (fill >= t - 0.22 ? (fill - (t - 0.22)) / 0.22 : 0);
        if (op <= 0.02) continue;
        var ink = P.cinnabar;
        if (v < 0.22) continue;                       /* 空 */
        else if (v < 0.52) {                          /* 横笔 */
          parts.push('<rect x="' + (cx + 2) + '" y="' + (cy + cell / 2 - 2.3) + '" width="' + (cell - 4) + '" height="4.6" rx="1.2" fill="' + ink + '" opacity="' + op.toFixed(2) + '"/>');
        } else if (v < 0.80) {                        /* 竖笔 */
          parts.push('<rect x="' + (cx + cell / 2 - 2.3) + '" y="' + (cy + 2) + '" width="4.6" height="' + (cell - 4) + '" rx="1.2" fill="' + ink + '" opacity="' + op.toFixed(2) + '"/>');
        } else {                                      /* 方块 */
          parts.push('<rect x="' + (cx + 2.6) + '" y="' + (cy + 2.6) + '" width="' + (cell - 5.2) + '" height="' + (cell - 5.2) + '" rx="1.6" fill="' + ink + '" opacity="' + op.toFixed(2) + '"/>');
        }
      }

      /* 印泥颗粒：细碎点斑驳，低不透明度 */
      var dots = 16;
      for (i = 0; i < dots; i++) {
        t = 0.05 + r() * 0.9;
        op = fill >= t ? 1 : 0;
        if (op <= 0) continue;
        rr = 0.7 + r() * 0.9;
        parts.push('<circle cx="' + (M + r() * (64 - M * 2)).toFixed(1) + '" cy="' + (M + r() * (64 - M * 2)).toFixed(1) +
          '" r="' + rr.toFixed(1) + '" fill="' + P.cinnabarDeep + '" opacity="' + (0.28 * op).toFixed(2) + '"/>');
      }

      /* 整体印泥厚薄：完成度越低越淡 */
      var groupOp = (0.22 + 0.78 * fill).toFixed(2);
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="' + size + '" height="' + size + '">' +
        '<g opacity="' + groupOp + '">' + parts.join('') + '</g></svg>';
    } catch (e) {
      return emptySvg(64, 64);
    }
  }

  /* ═══════════════════════════ 3. 节奏墨点 ═══════════════════════════ */
  function motif(seq, opts) {
    try {
      opts = opts || {};
      var P = pal(opts.theme);
      var list = (seq || []).map(Number).filter(function (n) { return n > 0; });
      if (!list.length) list = [1];
      var W = opts.width || 120, H = opts.height || 28, pad = 8;
      var dots = list.length + 1, days = [0], i;
      for (i = 0; i < list.length; i++) days.push(days[i] + Math.round(list[i]));
      var total = days[dots - 1] + 1;

      var parts = ['<line x1="' + pad + '" y1="' + H / 2 + '" x2="' + (W - pad) + '" y2="' + H / 2 + '" stroke="' + P.rule + '" stroke-width="1"/>'];
      for (i = 0; i < dots; i++) {
        var x = pad + (W - pad * 2) * days[i] / total;
        var anchor = i === 0;
        var rad = anchor ? 4 : 3.0 + (i % 3) * 0.35;
        var op = anchor ? 0.95 : 0.68 + 0.25 * ((dots - i) / dots);
        parts.push('<circle cx="' + x.toFixed(1) + '" cy="' + (H / 2) + '" r="' + rad.toFixed(1) +
          '" fill="' + P.ink + '" opacity="' + op.toFixed(2) + '"/>');
      }
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' + parts.join('') + '</svg>';
    } catch (e) {
      return emptySvg(120, 28);
    }
  }

  /* ═══════════════════════════ 4. 一滴墨 ═══════════════════════════ */
  function blot(seed, size, opts) {
    try {
      opts = opts || {};
      size = size || 64;
      var P = pal(opts.theme);
      var r = rng(hashStr(seed == null ? 'blot' : seed));
      var N = 20, c = size / 2, base = size * 0.30;
      var pts = [], i, a, rad;
      for (i = 0; i < N; i++) {
        a = (i / N) * Math.PI * 2;
        rad = base * (1 + 0.4 * (r() * 2 - 1));
        pts.push([c + Math.cos(a) * rad, c + Math.sin(a) * rad]);
      }
      /* 极坐标扰动闭合路径：二次曲线过中点，边缘自然毛刺 */
      function mid(p, q) { return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; }
      function smoothPath(scale) {
        var p = pts.map(function (q) { return [c + (q[0] - c) * scale, c + (q[1] - c) * scale]; });
        var d = 'M' + mid(p[N - 1], p[0]).map(function (v) { return v.toFixed(1); }).join(' ');
        for (var k = 0; k < N; k++) {
          var m = mid(p[k], p[(k + 1) % N]);
          d += ' Q' + p[k].map(function (v) { return v.toFixed(1); }).join(' ') + ' ' + m.map(function (v) { return v.toFixed(1); }).join(' ');
        }
        return d + ' Z';
      }

      var parts = [
        '<path d="' + smoothPath(1.35) + '" fill="' + P.ink + '" opacity="0.10"/>',
        '<path d="' + smoothPath(1) + '" fill="' + P.ink + '" opacity="0.92"/>'
      ];
      /* 溅出的小墨点 */
      for (i = 0; i < 2; i++) {
        var ang = r() * Math.PI * 2, dd = base * (1.15 + r() * 0.35);
        parts.push('<circle cx="' + (c + Math.cos(ang) * dd).toFixed(1) + '" cy="' + (c + Math.sin(ang) * dd).toFixed(1) +
          '" r="' + (0.9 + r() * 0.8).toFixed(1) + '" fill="' + P.ink + '" opacity="0.7"/>');
      }
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' + parts.join('') + '</svg>';
    } catch (e) {
      return emptySvg(64, 64);
    }
  }

  /* ═══════════════════════════ 5. 手绘细线 ═══════════════════════════ */
  function brushLine(width, seed, opts) {
    try {
      opts = opts || {};
      var P = pal(opts.theme);
      var W = width || 160, H = 14, n = 7;
      var r = rng(hashStr(seed == null ? 'line' : seed));
      var top = [], bot = [], i, t, x, y, hw;
      for (i = 0; i < n; i++) {
        t = i / (n - 1);
        x = W * t;
        y = H / 2 + (r() - 0.5) * 2.6;
        /* 两端渐细，中间略有起伏 */
        hw = 1.15 * (0.22 + 0.78 * Math.pow(Math.sin(Math.PI * t), 0.7));
        top.push([x, y - hw]);
        bot.push([x, y + hw]);
      }
      var d = 'M' + top[0].map(function (v) { return v.toFixed(1); }).join(' ');
      for (i = 1; i < n; i++) d += ' L' + top[i].map(function (v) { return v.toFixed(1); }).join(' ');
      for (i = n - 1; i >= 0; i--) d += ' L' + bot[i].map(function (v) { return v.toFixed(1); }).join(' ');
      d += ' Z';
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<path d="' + d + '" fill="' + P.ink + '" opacity="0.85"/></svg>';
    } catch (e) {
      return emptySvg(160, 14);
    }
  }

  /* ═══════════════════════════ 6. 一日流水 ═══════════════════════════ */
  function dayline(items, opts) {
    try {
      opts = opts || {};
      var P = pal(opts.theme);
      var W = opts.width || 300, H = opts.height || 40, pad = 14;
      var list = (items || []).map(function (it) {
        var at = Number(it && it.at);
        if (at > 24) at = at / 60;            /* 兼容分钟入参 */
        return { at: clamp(at || 0, 0, 24), done: !!(it && it.done), title: (it && it.title) || '' };
      }).sort(function (a, b) { return a.at - b.at; });

      var parts = [], i, x, y = H / 2;
      function X(at) { return pad + (W - pad * 2) * at / 24; }

      /* 已完成：相邻完成点之间墨色相连 */
      var prevDone = null;
      for (i = 0; i < list.length; i++) {
        x = X(list[i].at);
        if (list[i].done) {
          if (prevDone != null) {
            parts.push('<line x1="' + prevDone.toFixed(1) + '" y1="' + y + '" x2="' + x.toFixed(1) + '" y2="' + y +
              '" stroke="' + P.ink + '" stroke-width="1.6" opacity="0.8"/>');
          }
          parts.push('<circle cx="' + x.toFixed(1) + '" cy="' + y + '" r="3.6" fill="' + P.ink + '" opacity="0.92"/>');
          prevDone = x;
        } else {
          parts.push('<circle cx="' + x.toFixed(1) + '" cy="' + y + '" r="2.4" fill="none" stroke="' + P.ink3 + '" stroke-width="1.2" opacity="0.6"/>');
          prevDone = null;
        }
      }
      /* 淡底轨 */
      parts.unshift('<line x1="' + pad + '" y1="' + y + '" x2="' + (W - pad) + '" y2="' + y + '" stroke="' + P.rule + '" stroke-width="1"/>');
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' + parts.join('') + '</svg>';
    } catch (e) {
      return emptySvg(300, 40);
    }
  }

  global.Ink = {
    paper: paper,
    seal: seal,
    motif: motif,
    blot: blot,
    brushLine: brushLine,
    dayline: dayline,
    /* 暴露内部调色板，便于文档与样式核对，不承诺稳定 */
    _pal: PAL
  };
})(typeof window !== 'undefined' ? window : this);
