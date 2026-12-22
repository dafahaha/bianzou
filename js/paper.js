/* ═══════════════════════════════════════════════════════════
   纸：把「真纸」烘成一张无缝小图
   ───────────────────────────────────────────────────────────
   为什么不是 SVG：Chromium 在 background-image 里不渲染
   feTurbulence / mask，SVG 纸纹只能靠预烘的渐变，纹不成「纸」。
   这里改用 canvas 现算一次可平铺的噪声图（周期格点插值保证
   接缝为零），512×512，一张约 25~60 ms，只烘一次，之后复用。

   Paper.bake('light'|'dark') -> Promise<dataURL>（内部有缓存）
   Paper.apply(theme)         -> 把结果写到 --paper-img 上
   Paper.url(theme)           -> 同步拿已有结果（没烘过就是 ''）
   Paper.ready                -> 全部主题烘完的 Promise
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var S = 512;

  var PAL = {
    light: {
      base: [250, 248, 243],
      shade: [216, 202, 176],   /* 水渍压暗的色相，偏暖褐 */
      warm: [238, 229, 210],    /* 透光处偏黄 */
      fiber: [206, 192, 168],
      seed: 20261222
    },
    dark: {
      base: [21, 20, 19],
      shade: [8, 7, 7],
      warm: [46, 37, 28],
      fiber: [70, 58, 44],
      seed: 20261223
    }
  };

  var cache = {};

  /* ── 确定性随机 ── */
  function rnd(seed) {
    var s = seed >>> 0;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  /* ── 周期格点噪声：周期必须整除 S，这样平铺时左右上下正好接上 ── */
  function lattice(period, rand) {
    var g = new Float32Array(period * period), i;
    for (i = 0; i < g.length; i++) g[i] = rand() * 2 - 1;
    return g;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }

  function sample(g, period, x, y) {
    var fx = x / S * period, fy = y / S * period;
    var x0 = Math.floor(fx), y0 = Math.floor(fy);
    var tx = smooth(fx - x0), ty = smooth(fy - y0);
    var x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    x0 = ((x0 % period) + period) % period;
    y0 = ((y0 % period) + period) % period;
    var a = g[y0 * period + x0], b = g[y0 * period + x1];
    var c = g[y1 * period + x0], d = g[y1 * period + x1];
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
  }

  /* fbm：几层周期噪声叠加，低频给「厚薄不均」，高频给「纸面颗粒」 */
  function buildNoise(rand) {
    var layers = [
      { period: 4, amp: 1.00 },
      { period: 8, amp: 0.55 },
      { period: 16, amp: 0.34 },
      { period: 32, amp: 0.20 },
      { period: 64, amp: 0.12 },
      { period: 128, amp: 0.07 }
    ];
    layers.forEach(function (l) { l.g = lattice(l.period, rand); });
    var total = layers.reduce(function (s, l) { return s + l.amp; }, 0);
    var out = new Float32Array(S * S);
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var v = 0;
        for (var i = 0; i < layers.length; i++) {
          v += sample(layers[i].g, layers[i].period, x, y) * layers[i].amp;
        }
        out[y * S + x] = v / total;
      }
    }
    return out;
  }

  /* ── 纤维：短而弯的细线，跨边界时绕回去再画一遍，接缝不露 ── */
  function drawFibers(ctx, pal, rand) {
    var n = 46, i;
    ctx.lineCap = 'round';
    for (i = 0; i < n; i++) {
      var x = rand() * S, y = rand() * S;
      var len = 6 + rand() * 38;
      var ang = rand() * Math.PI * 2;
      var bend = (rand() - 0.5) * 0.9;
      var w = 0.3 + rand() * 0.6;
      var a = 0.045 + rand() * 0.11;
      ctx.strokeStyle = 'rgba(' + pal.fiber[0] + ',' + pal.fiber[1] + ',' + pal.fiber[2] + ',' + a.toFixed(3) + ')';
      ctx.lineWidth = w;
      for (var ox = -1; ox <= 1; ox++) {
        for (var oy = -1; oy <= 1; oy++) {
          var bx = x + ox * S, by = y + oy * S;
          if (bx < -60 || bx > S + 60 || by < -60 || by > S + 60) continue;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(
            bx + Math.cos(ang + bend) * len * 0.5, by + Math.sin(ang + bend) * len * 0.5,
            bx + Math.cos(ang) * len, by + Math.sin(ang) * len
          );
          ctx.stroke();
        }
      }
    }
  }

  function bake(theme) {
    theme = theme === 'dark' ? 'dark' : 'light';
    if (cache[theme]) return Promise.resolve(cache[theme]);
    return new Promise(function (resolve) {
      var cv = document.createElement('canvas');
      cv.width = S; cv.height = S;
      var ctx = cv.getContext('2d');
      var pal = PAL[theme];
      var rand = rnd(pal.seed);
      var noise = buildNoise(rand);

      /* 1. 底色 + 厚薄不均（低频压暗/透光，这一层就是「宣纸的云」） */
      var img = ctx.createImageData(S, S);
      var d = img.data;
      var b = pal.base, sh = pal.shade, wm = pal.warm;
      for (var i = 0, p = 0; i < noise.length; i++, p += 4) {
        var v = noise[i];                       /* -1..1 */
        var dark = v < 0 ? -v : 0;              /* 暗处 */
        var lite = v > 0 ? v : 0;               /* 亮处 */
        /* 低频放大、高频收着，靠 0.62 次幂让暗块更成团 */
        var k = Math.pow(dark, 0.62) * 0.115;
        var h = lite * 0.075;
        var r = b[0] + (sh[0] - b[0]) * k + (wm[0] - b[0]) * h;
        var g = b[1] + (sh[1] - b[1]) * k + (wm[1] - b[1]) * h;
        var bl = b[2] + (sh[2] - b[2]) * k + (wm[2] - b[2]) * h;
        d[p] = r; d[p + 1] = g; d[p + 2] = bl; d[p + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);

      /* 2. 纤维 */
      drawFibers(ctx, pal, rand);

      /* 3. 极细颗粒（每像素 ±1 阶，模拟纸面的「齿」，眼睛几乎看不见但没有就假） */
      var grain = ctx.getImageData(0, 0, S, S);
      var gd = grain.data;
      var gr = rnd(pal.seed ^ 0x9e3779b9);
      for (var q = 0; q < gd.length; q += 4) {
        var t = (gr() - 0.5) * 5.2;
        gd[q] += t; gd[q + 1] += t; gd[q + 2] += t * 0.92;
      }
      ctx.putImageData(grain, 0, 0);

      cache[theme] = cv.toDataURL('image/png');
      resolve(cache[theme]);
    });
  }

  function url(theme) { return cache[theme === 'dark' ? 'dark' : 'light'] || ''; }

  function apply(root, theme) {
    theme = theme === 'dark' ? 'dark' : 'light';
    var el = root || (global.document && global.document.documentElement);
    if (!el || !el.style) return;
    var u = url(theme);
    if (u) { el.style.setProperty('--paper-img', 'url("' + u + '")'); return; }
    bake(theme).then(function (u2) {
      /* 烘好时用户可能已经切了主题，只在还匹配时才写 */
      if ((global.document.documentElement.dataset.theme || 'light') === theme) {
        el.style.setProperty('--paper-img', 'url("' + u2 + '")');
      }
    });
  }

  /* 预热两个主题，切换时不闪 */
  var ready = (global.document && document.createElement)
    ? Promise.all([bake('light'), bake('dark')]).then(function () { return true; })
    : Promise.resolve(false);

  global.Paper = { bake: bake, url: url, apply: apply, ready: ready, _size: S };
})(typeof window !== 'undefined' ? window : this);
