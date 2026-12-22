/* ─────────────────────────────────────────────
   变奏 · 生成式美术系统「纸 · 墨 · 朱」
   纯 SVG 运行时生成：零素材、零依赖、离线可用
   - paper     手工纸纹（可平铺背景）
   - seal      今日之印（真汉字 · 白文/朱文 · 完成度驱动印泥）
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
        [0.30, 0.34, 0.40, 0.40], [0.70, 0.62, 0.44, 0.32],
        [0.58, 0.22, 0.34, 0.27], [0.22, 0.74, 0.38, 0.25]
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
      var fOp = 0.015 * grainK;
      var dOp = 0.015 * grainK;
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
  var sealSeq = 0;
  var CN_M = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  var CN_D = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

  function cnMonth(m) { return CN_M[m - 1] + '月'; }
  function cnDay(d) {
    if (d < 10) return '初' + CN_D[d - 1];
    if (d === 10) return '初十';
    if (d < 20) return '十' + CN_D[d - 11];
    if (d === 20) return '二十';
    if (d < 30) return '廿' + CN_D[d - 21];
    return '三十';
  }

  /* 公历日期 → 印面汉字（月 + 日，竖排用单字数组） */
  function sealChars(dateStr) {
    var m = String(dateStr == null ? '' : dateStr).match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) return ['今', '日'];
    return (cnMonth(+m[2]) + cnDay(+m[3])).split('');
  }

  function seal(dateStr, fill, opts) {
    try {
      opts = opts || {};
      fill = fill == null ? 1 : Number(fill);
      if (fill > 1) fill = fill / 100;          /* 兼容 0..100 百分数入参 */
      fill = clamp(fill, 0, 1);
      var P = pal(opts.theme);
      var size = opts.size || 64;
      var style = opts.style === 'zhuwen' ? 'zhuwen' : 'baiwen';
      var seed = hashStr(dateStr);
      var r = rng(seed);
      var h = seed.toString(36) + '_' + (++sealSeq);   /* 同文档多枚印章：ID 必须唯一 */
      var serif = "'Songti SC','Noto Serif SC','Source Han Serif SC',Georgia,serif";

      var chars = sealChars(dateStr);
      var rightN = Math.ceil(chars.length / 2);
      var right = chars.slice(0, rightN);       /* 右列先读，自上而下 */
      var left = chars.slice(rightN);

      /* 压力遮罩半径：低完成度只盖上一角，高完成度满印
         注意半径要给足：汉字骨架（x 0.34~0.66 / y 0.28~0.85）必须永远在
         印泥范围内，否则小尺寸下会像「渲染坏了」而不是「盖得轻」 */
      var pr = 0.72 + 0.30 * fill;
      var pcx = (0.34 + r() * 0.12).toFixed(2);
      var pcy = (0.30 + r() * 0.12).toFixed(2);
      var press = (0.62 + 0.38 * fill).toFixed(2);
      var chipSeed = hashStr(String(dateStr) + '#chip') % 1000;

      var defs = [];
      /* 崩口滤镜：湍流位移让边框与字缘有细微破损 */
      defs.push('<filter id="w' + h + '" x="-5%" y="-5%" width="110%" height="110%">' +
        '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="' + (seed % 1000) + '" result="n"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="n" scale="2.0" xChannelSelector="R" yChannelSelector="G"/></filter>');
      /* 啃红噪声：随机吃掉少量印泥，模拟印泥不匀 */
      defs.push('<filter id="n' + h + '"><feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="' + chipSeed + '" result="t"/>' +
        '<feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.9 0.9 0.9 0 -0.55"/></filter>');
      defs.push('<mask id="c' + h + '"><rect width="100" height="100" fill="#fff"/>' +
        '<rect width="100" height="100" filter="url(#n' + h + ')" fill="#000" opacity="0.22"/></mask>');
      /* 压力遮罩：径向白渐变，椭圆内为盖到的印泥，外围渐隐归零 */
      defs.push('<radialGradient id="p' + h + '" cx="' + pcx + '" cy="' + pcy + '" r="' + pr.toFixed(2) + '">' +
        '<stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="70%" stop-color="#fff" stop-opacity="1"/>' +
        '<stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient>');
      defs.push('<mask id="pm' + h + '"><rect width="100" height="100" fill="url(#p' + h + ')"/></mask>');

      /* 印面文字：2 列竖排，右列先读（x=66）、左列后读（x=34），三行 y=28/51/74 */
      var g = [], i, x, y;
      function text(ch, col, row) {
        x = col === 0 ? 66 : 34; y = 28 + row * 23;
        g.push('<text x="' + x + '" y="' + y + '" font-family="' + serif + '" font-size="21" font-weight="700" ' +
          'text-anchor="middle" dominant-baseline="central" fill="' + (style === 'baiwen' ? '#FAF8F3' : P.cinnabar) + '">' + ch + '</text>');
      }
      for (i = 0; i < right.length; i++) text(right[i], 0, i);
      for (i = 0; i < left.length; i++) text(left[i], 1, i);

      var inner;
      if (style === 'baiwen') {
        /* 白文：红底挖白字，外加一圈白框 */
        inner = '<rect x="7" y="7" width="86" height="86" rx="5" fill="' + P.cinnabar + '"/>' +
          '<rect x="12" y="12" width="76" height="76" rx="3" fill="none" stroke="#FAF8F3" stroke-width="1.6" opacity="0.85"/>' +
          g.join('');
      } else {
        /* 朱文：白底红字 + 红边框 */
        inner = '<rect x="8" y="8" width="84" height="84" rx="4" fill="' + P.paper + '"/>' +
          '<rect x="8" y="8" width="84" height="84" rx="4" fill="none" stroke="' + P.cinnabar + '" stroke-width="3"/>' +
          g.join('');
      }

      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="' + size + '" height="' + size + '">' +
        '<defs>' + defs.join('') + '</defs>' +
        '<g opacity="' + press + '" mask="url(#pm' + h + ')"><g filter="url(#w' + h + ')" mask="url(#c' + h + ')">' + inner + '</g></g></svg>';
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

      /* 时标刻度：6 / 12 / 18 / 23，极浅竖向参考线 */
      var ticks = [6, 12, 18, 23];
      for (i = 0; i < ticks.length; i++) {
        var tx = X(ticks[i]);
        parts.push('<line x1="' + tx.toFixed(1) + '" y1="8" x2="' + tx.toFixed(1) + '" y2="' + (H - 6) +
          '" stroke="' + P.rule + '" stroke-width="1" opacity="0.6"/>');
        parts.push('<text x="' + tx.toFixed(1) + '" y="10" font-size="8" fill="' + P.ink3 + '" text-anchor="middle">' + ticks[i] + '</text>');
      }
      /* 淡底轨 */
      parts.push('<line x1="' + pad + '" y1="' + y + '" x2="' + (W - pad) + '" y2="' + y + '" stroke="' + P.rule + '" stroke-width="1"/>');

      /* 毛笔一笔带过：两端收尖、中间略粗的连线 ribbons */
      function ribbon(x1, x2) {
        var n = 4, top = [], bot = [], k, t, hw;
        for (k = 0; k <= n; k++) {
          t = k / n;
          var rx = x1 + (x2 - x1) * t;
          hw = 1.5 * (0.45 + 0.55 * Math.sin(Math.PI * t));
          top.push([rx, y - hw]);
          bot.push([rx, y + hw]);
        }
        var d = 'M' + top[0].map(function (v) { return v.toFixed(1); }).join(' ');
        for (k = 1; k <= n; k++) d += ' L' + top[k].map(function (v) { return v.toFixed(1); }).join(' ');
        for (k = n; k >= 0; k--) d += ' L' + bot[k].map(function (v) { return v.toFixed(1); }).join(' ');
        return '<path d="' + d + ' Z" fill="' + P.ink + '" opacity="0.8"/>';
      }

      /* 已完成：相邻完成点之间墨色相连；未完成：空心细环 */
      var prevDone = null;
      for (i = 0; i < list.length; i++) {
        x = X(list[i].at);
        if (list[i].done) {
          if (prevDone != null) parts.push(ribbon(prevDone, x));
          parts.push('<circle cx="' + x.toFixed(1) + '" cy="' + y + '" r="4.2" fill="' + P.ink + '" opacity="0.95"/>');
          prevDone = x;
        } else {
          parts.push('<circle cx="' + x.toFixed(1) + '" cy="' + y + '" r="3" fill="none" stroke="' + P.ink3 + '" stroke-width="1.1" opacity="0.6"/>');
          prevDone = null;
        }
      }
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
