/* ─────────────────────────────────────────────
   整理 · 两层
   L1 规则引擎：本地、瞬时、离线可用（永远兜底）
   L2 大模型：一键把一周碎便签压成一份可接受的整理稿
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  /* AI 走的是家里那台电脑的 /api/ai（key 在那边）。
     手机上如果是从 GitHub Pages 那层壳进来的，本机来源不是电脑，
     所以要按同步地址去拼；在同一台机器上时两者是一样的。 */
  function apiBase() {
    try {
      const s = (global.Store && Store.state && Store.state.settings) || {};
      const u = String(s.syncUrl || '').trim().replace(/\/+$/, '');
      if (u) return u;
    } catch (e) {}
    return '';
  }

  const BLOCK_WORDS = {
    dawn: ['早', '起床', '晨', '早饭', '早点', '早饭前', '出门前'],
    am:   ['上午', '开会', '上班', '汇报', '见客户', '上午'],
    noon: ['中午', '午饭', '午休', '午餐', '吃饭'],
    pm:   ['下午', '午后', '下班', '盘后', '傍晚'],
    eve:  ['晚上', '睡前', '晚饭', '夜里', '晚', '洗澡']
  };
  const PRIMARY_WORDS = ['一定', '必须', '重要', '急', '!!', '！', '别忘', '记得', '关键'];
  const FILLER = /^(今天|明天|后天|待会|待会儿|回头|记得|要|需要|那个)/;

  function detectBlock(text) {
    for (const [id, words] of Object.entries(BLOCK_WORDS)) {
      for (const w of words) if (text.indexOf(w) !== -1) return id;
    }
    return null;
  }

  function clean(text) {
    return text
      .replace(/\s+/g, ' ')
      .replace(FILLER, '')
      .replace(/^[，,、。.\-—\s]+/, '')
      .trim();
  }

  function isPrimary(text) {
    return PRIMARY_WORDS.some(w => text.indexOf(w) !== -1);
  }

  /* ── L1 本地规则整理 ── */
  function localOrganize(notes) {
    const seen = new Map();
    const out = [];

    for (const n of notes) {
      const raw = n.title || '';
      const t = clean(raw);
      if (!t) continue;
      const key = t.replace(/[，,。.\s]/g, '').toLowerCase();
      if (seen.has(key)) {
        seen.get(key).dupes.push(n.id);
        continue;
      }
      const rec = {
        fromIds: [n.id],
        dupes: [],
        title: t,
        block: detectBlock(raw) || 'am',
        primary: isPrimary(raw),
        reason: ''
      };
      if (rec.block) rec.reason = '句中提到时间';
      if (rec.primary) rec.reason = rec.reason ? rec.reason + ' · 语带强调' : '语带强调';
      seen.set(key, rec);
      out.push(rec);
    }
    return out;
  }

  /* ── L2 大模型整理 ── */
  function buildPrompt(notes, blocks) {
    const list = notes.map((n, i) => `${i + 1}. ${n.title}`).join('\n');
    const blockDesc = blocks.map(b => `${b.id}=${b.name}(${b.from}-${b.to})`).join('，');
    return [
      '你是一个极简日程助手。把下面这些用户随手记的便签，整理成今天可以直接执行的条目。',
      `可用的时间块：${blockDesc}。`,
      '规则：',
      '1. 合并语义重复的条目（如"买牛奶"和"去超市买奶"算重复）。',
      '2. 每条标题压到 12 字以内，动词开头，去掉"记得/要/明天"这类废话。',
      '3. 为每条指定最合适的时间块 id，判断依据是事情性质和时间词。',
      '4. 标出最多 3 条"今天最要紧"的，primary=true。',
      '5. 不要新增用户没提的事。',
      '6. 严格输出 JSON 数组，不要任何解释、不要 markdown 代码块。',
      '格式：[{"title":"...","block":"dawn|am|noon|pm|eve","primary":true|false,"from":[原始条目的序号]}]',
      '',
      '便签：',
      list
    ].join('\n');
  }

  function parseModelJSON(text) {
    if (!text) throw new Error('空返回');
    let s = String(text).trim();
    s = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const a = s.indexOf('['), b = s.lastIndexOf(']');
    if (a === -1 || b === -1) throw new Error('模型没按格式返回');
    const arr = JSON.parse(s.slice(a, b + 1));
    if (!Array.isArray(arr)) throw new Error('格式不对');
    return arr.filter(x => x && x.title).map(x => ({
      title: String(x.title).slice(0, 40),
      block: ['dawn', 'am', 'noon', 'pm', 'eve'].includes(x.block) ? x.block : 'am',
      primary: !!x.primary,
      from: Array.isArray(x.from) ? x.from : [],
      reason: 'AI 归并'
    }));
  }

  async function remoteOrganize(notes, blocks) {
    const body = {
      messages: [
        { role: 'system', content: '你只输出 JSON，不输出任何其他文字。' },
        { role: 'user', content: buildPrompt(notes, blocks) }
      ]
    };
    const res = await fetch(apiBase() + '/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error('整理服务返回 ' + res.status + (t ? '：' + t.slice(0, 120) : ''));
    }
    const data = await res.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    return parseModelJSON(content);
  }

  /* ── 一句话建规则 ──
     例：
       背单词 早 1,3,2,4
       喝水 每天
       隔两天 洗一次床单
       健身 每周3次 择时
       交房租 明天 下午
     返回 { title, block, dateOffset, weekDay, rule }
  */

  const SYN_BLOCK = [
    [/上午/, 'am'],
    [/中午|午饭|午休|午间|饭前/, 'noon'],
    [/下午|午后|傍晚|饭后/, 'pm'],
    [/晚上|晚间|夜里|睡前|晚饭|下班/, 'eve'],
    [/早上|早晨|清早|一大早|起床|早起|早/, 'dawn'],
    [/上班/, 'am'],
    [/晚/, 'eve']
  ];

  const SYN_DATE = [
    [/大后天/, 3],
    [/后天/, 2],
    [/明天|明日/, 1],
    [/今天|今日/, 0]
  ];

  const CN_NUM = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  const WD = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };

  function toNum(x) {
    if (/^\d+$/.test(x)) return Number(x);
    return CN_NUM[x] || 0;
  }

  /* 一天里的第几个钟点 → 落在哪一块 */
  function clockBlock(h) {
    if (h < 5) return 'eve';
    if (h < 9) return 'dawn';
    if (h < 12) return 'am';
    if (h < 14) return 'noon';
    if (h < 18) return 'pm';
    return 'eve';
  }

  function parseQuick(raw) {
    let s = String(raw || '').trim();
    if (!s) return null;

    let block = null, dateOffset = null, weekDay = null, rule = null, hintBlock = null;

    /* 1. 数字序列 1,3,2,4（至少两个数） */
    const seqM = s.match(/(\d+(?:\s*[-,，、·／\/]\s*\d+)+)/);
    if (seqM) {
      const nums = seqM[1].split(/[-,，、·／\/\s]+/).map(Number).filter(n => n > 0 && n < 366);
      if (nums.length >= 2) {
        rule = { kind: 'sequence', seq: nums };
        s = s.replace(seqM[1], ' ');
      }
    }

    if (!rule) {
      let m;
      /* 2. 每周 N 次 */
      if ((m = s.match(/每\s*周\s*([0-9一二三四五六七])\s*次/))) {
        const n = toNum(m[1]) || 3;
        rule = { kind: 'random', perWeek: Math.max(1, Math.min(7, n)) };
        s = s.replace(m[0], ' ');
      }
      /* 3. 每天 / 每晚 / 每早（「天天」要防止吃进「今天天气」里的那两个字） */
      else if ((m = s.match(/每\s*晚|每天晚上/))) {
        rule = { kind: 'interval', interval: 1 };
        hintBlock = 'eve';
        s = s.replace(m[0], ' ');
      }
      else if ((m = s.match(/每\s*早|每天早|每天早上/))) {
        rule = { kind: 'interval', interval: 1 };
        hintBlock = 'dawn';
        s = s.replace(m[0], ' ');
      }
      else if ((m = s.match(/每\s*天|每日|day\s*by\s*day/i))) {
        rule = { kind: 'interval', interval: 1 };
        s = s.replace(m[0], ' ');
      }
      else if ((m = s.match(/天天/)) && !/[今明昨前后每]/.test(s.charAt(m.index - 1))) {
        rule = { kind: 'interval', interval: 1 };
        s = s.replace(m[0], ' ');
      }
      /* 3.5 每天以外的固定频率：隔天 / 每个月 / 双周 */
      else if ((m = s.match(/隔\s*天|隔\s*日/))) {
        rule = { kind: 'interval', interval: 2 };
        s = s.replace(m[0], ' ');
      }
      else if ((m = s.match(/每\s*(?:个)?\s*月|每月/))) {
        rule = { kind: 'interval', interval: 30 };
        s = s.replace(m[0], ' ');
      }
      else if ((m = s.match(/每\s*(?:两|二)?\s*(?:个)?\s*(?:周|星期)(?![一二三四五六日天\d])/))) {
        rule = { kind: 'interval', interval: /两|二/.test(m[0]) ? 14 : 7 };
        s = s.replace(m[0], ' ');
      }
      /* 3.6 每周三这种：是习惯，不是「下周三」那一件 */
      else if ((m = s.match(/每\s*(?:周|星期)([一二三四五六日天])/))) {
        rule = { kind: 'cycle', cycleLen: 7, offsets: [WD[m[1]]] };
        s = s.replace(m[0], ' ');
      }
      /* 4. 隔 N 天 / 每 N 天 */
      else if ((m = s.match(/隔\s*(\d+|[一两二三四五六七八九十])\s*天|每\s*(\d+|[一两二三四五六七八九十])\s*天/))) {
        rule = { kind: 'interval', interval: Math.max(1, toNum(m[1] || m[2])) };
        s = s.replace(m[0], ' ');
      }
      /* 5. 工作日 / 周末 */
      else if ((m = s.match(/工作日|上班日/))) {
        rule = { kind: 'cycle', cycleLen: 7, offsets: [0, 1, 2, 3, 4] };
        s = s.replace(m[0], ' ');
      }
      else if ((m = s.match(/周末|双休/))) {
        rule = { kind: 'cycle', cycleLen: 7, offsets: [5, 6] };
        s = s.replace(m[0], ' ');
      }
      /* 6. 随机 */
      else if ((m = s.match(/随机|择时|摇骰|骰子|看时辰|择吉/))) {
        rule = { kind: 'random', perWeek: 3, method: /择时|时辰|择吉/.test(m[0]) ? 'almanac' : 'dice' };
        s = s.replace(m[0], ' ');
      }
    }

    /* 择时/骰子可叠加在随机规则上 */
    if (rule && rule.kind === 'random' && !rule.method) {
      if (/择时|时辰|择吉/.test(s)) { rule.method = 'almanac'; s = s.replace(/择时|时辰|择吉/g, ' '); }
      else if (/随机|摇|骰/.test(s)) { rule.method = 'dice'; s = s.replace(/随机|摇|骰/g, ' '); }
      else rule.method = 'almanac';
    }

    /* 星期几 */
    const wdM = s.match(/(?:下)?(?:周|星期)([一二三四五六日天])/);
    if (wdM) { weekDay = WD[wdM[1]]; s = s.replace(wdM[0], ' '); }

    let clockH = null;

    /* 日期词 */
    /* 今早 / 今晚 / 明早 / 明晚 / 明天下午：一句话里同时给了「哪天」和「哪一段」 */
    const dayTimeM = s.match(/(今|明)(?:天)?\s*(早上|早晨|清早|上午|中午|下午|傍晚|晚上|晚|夜|早)/);
    if (dayTimeM) {
      dateOffset = dayTimeM[1] === '今' ? 0 : 1;
      const tp = dayTimeM[2];
      hintBlock = /早|晨/.test(tp) ? 'dawn'
        : /上午/.test(tp) ? 'am'
          : /中午/.test(tp) ? 'noon'
            : /下午|傍晚/.test(tp) ? 'pm' : 'eve';
      s = s.replace(dayTimeM[0], ' ');
    }

    /* N 小时后：今天之内往后推几个小时 */
    const hourLater = s.match(/(\d{1,2}|[一两二三四五六七八九十]{1,2})\s*(?:个)?\s*小时\s*(?:以?后|之后)/);
    if (hourLater && !dayTimeM) {
      const n = toNum(hourLater[1]);
      if (n >= 1 && n <= 12) {
        dateOffset = 0;
        clockH = (new Date().getHours() + n) % 24;
        s = s.replace(hourLater[0], ' ');
      }
    }

    /* N 天后 / N 天之后：是「具体哪天」，别被下面的「N 天内」抢走 */
    const laterM = s.match(/(\d+|[一两二三四五六七八九十]{1,2})\s*天\s*(?:以?后|之后)/);
    if (laterM) {
      const n = toNum(laterM[1]);
      if (n >= 1 && n <= 365) { dateOffset = n; s = s.replace(laterM[0], ' '); }
    }
    if (dateOffset == null) {
      for (const [re, off] of SYN_DATE) {
        const m = s.match(re);
        if (m) { dateOffset = off; s = s.replace(m[0], ' '); break; }
      }
    }

    /* 钟点：7:40 / 7点 / 七点半 → 先记住几点，文字一律从标题里拿掉 */
    const hm = s.match(/(\d{1,2})\s*[:：]\s*(\d{2})/) || s.match(/(\d{1,2}|[一二三四五六七八九十]{1,2})\s*点(半|\d{1,2}分?)?/);
    if (hm) {
      const h = /[:：]/.test(hm[0]) ? Number(hm[1]) : toNum(hm[1]);
      if (h >= 0 && h <= 24) { clockH = h; s = s.replace(hm[0], ' '); }
    }

    /* 时间块 */
    const preBlockS = s;          /* 剥块之前的样子：万一剥完没标题，用它兜回来 */
    for (const [re, id] of SYN_BLOCK) {
      if (re.test(s)) {
        block = id;
        s = s.replace(re, ' ');
        break;
      }
    }
    if (!block && hintBlock) block = hintBlock;
    if (!block && clockH != null) block = clockBlock(clockH);

    /* 预估用时：2h / 1.5小时 / 40分钟 / 半小时 / 一刻钟 / 3格（一格 = 半小时）
       注意别把「价格 15 块」这类钱数认成时长 */
    let est = null;
    let estM = s.match(/(\d+(?:\.\d+)?)\s*(?:个)?\s*(小时|钟头|分钟|分|h|H|格)/);
    if (estM) {
      const v = Number(estM[1]);
      const u = estM[2];
      const mins = /格/.test(u) ? Math.round(v * 30)
        : /分钟|分/.test(u) ? Math.round(v)
          : Math.round(v * 60);
      if (mins >= 1 && mins <= 720) { est = mins; s = s.replace(estM[0], ' '); }
    } else if ((estM = s.match(/(半|一|两|二|三)\s*(?:个)?\s*(小时|钟头)/))) {
      const mins = Math.round((estM[1] === '半' ? 0.5 : toNum(estM[1])) * 60);
      if (mins > 0) { est = mins; s = s.replace(estM[0], ' '); }
    } else if ((estM = s.match(/半小时|半个钟头|一刻钟/))) {
      est = /一刻/.test(estM[0]) ? 15 : 30;
      s = s.replace(estM[0], ' ');
    }

    /* 钟点已经在上头处理，这里只剩预估用时的收尾 */

    /* 紧急窗口：三天内 / 5天内 / 一周内 / 半个月内（没定日子的事，自己挑最空的一天）
       「内」不能省，否则「三天后」这类已定日子的也会被抢过来 */
    let floatDays = null;
    const winM = s.match(/([0-9一两二三四五六七八九十]{1,2})\s*天\s*(?:之)?内/);
    const winW = s.match(/(半|一|两|二|1|2)\s*(?:个)?\s*(周|星期|月)\s*(?:之)?内/);
    if (winM) {
      const n = toNum(winM[1]);
      if (n >= 1 && n <= 60) { floatDays = n; s = s.replace(winM[0], ' '); }
    } else if (winW) {
      const k = /半/.test(winW[1]) ? 0.5 : (/一|1/.test(winW[1]) ? 1 : 2);
      floatDays = Math.round((/月/.test(winW[2]) ? 30 : 7) * k);
      s = s.replace(winW[0], ' ');
    }

    /* 剩下的就是标题；如果剥完一个不剩，说明这句话本身就是「块词」（比如「7:40 起床」），
       那就把块词还回标题，不能因为「认出了什么时候」就把事情弄丢 */
    const clean = t => t
      .replace(/\s+/g, ' ')
      .replace(/^[，,、。.\-—：:\s]+|[，,、。.\-—：:\s]+$/g, '')
      .trim();
    let title = clean(s);
    if (!title && /起床|早起|上班|下班|饭前|饭后|睡前|午饭|晚饭|早饭|夜班/.test(preBlockS)) {
      title = clean(preBlockS);
    }
    /* 「晚饭 20 块」：钱别变成标题，也别把「晚饭」弄丢 */
    if (/^\d+(?:\.\d+)?\s*(?:块|元|块钱)$/.test(title) && preBlockS.trim()) {
      title = clean(preBlockS);
    }

    if (!title) return null;
    return { title, block, dateOffset, weekDay, rule, est, floatDays, raw: String(raw).trim() };
  }

  /* 把解析结果落成数据 */
  function buildFromRule(p) {
    if (!p) return null;
    const allBlocks = Store.BLOCKS.map(b => b.id);

    if (p.rule) {
      if (p.rule.kind === 'random') {
        const pool = p.block ? [p.block] : ['pm', 'eve'];
        const item = Store.addItem({
          title: p.title, mode: 'random', block: pool[0],
          rhythm: null, rolls: {}, est: p.est || null,
          random: { pool, perWeek: p.rule.perWeek || 3, method: p.rule.method || 'almanac' }
        });
        Store.ensureDays(D.today(), 15);
        return { kind: 'random', item };
      }
      const block = p.block || 'am';
      const base = { anchor: D.today(), block };
      let rhythm;
      if (p.rule.kind === 'interval') rhythm = { type: 'interval', interval: p.rule.interval, ...base };
      else if (p.rule.kind === 'sequence') rhythm = { type: 'sequence', seq: p.rule.seq, ...base };
      else rhythm = { type: 'cycle', cycleLen: p.rule.cycleLen, offsets: p.rule.offsets, ...base };
      const item = Store.addItem({ title: p.title, mode: 'rhythm', block, rhythm, random: null, rolls: {}, est: p.est || null });
      Store.ensureDays(D.today(), 15);
      return { kind: 'rhythm', item };
    }

    const e = Store.addNote(p.title);
    if (p.est) Store.updateEntry(e.id, { est: p.est });

    /* 只给了紧急窗口：挑窗口里最空的那一天 */
    if (p.floatDays && p.dateOffset == null && p.weekDay == null) {
      const r = Store.placeFloat(e.id, p.floatDays, p.block);
      return { kind: 'float', entry: e, date: r.date, days: p.floatDays };
    }
    if (p.weekDay != null) {
      const today = D.parse(D.today());
      const cur = today.getDay();
      let delta = (p.weekDay - cur + 7) % 7;
      if (delta === 0) delta = 7; // 指下一个周X
      const d = D.addDays(D.today(), delta);
      Store.placeEntry(e.id, d, p.block || 'am');
      return { kind: 'task', entry: e, date: d };
    }
    if (p.dateOffset != null) {
      const d = D.addDays(D.today(), p.dateOffset);
      Store.placeEntry(e.id, d, p.block || 'am');
      return { kind: 'task', entry: e, date: d };
    }
    /* 只说了时间段：就当作今天这一块的事 */
    if (p.block) {
      Store.placeEntry(e.id, D.today(), p.block);
      return { kind: 'task', entry: e, date: D.today() };
    }
    return { kind: 'note', entry: e };
  }

  /* ─────────────────────────────────────────────
     L2 加的几件真事
     共同点：都只在「人卡住」或「要收尾」的时候出现，
     平时一句都不多说。
     ───────────────────────────────────────────── */

  /* 最近一次是不是走的本地兜底（UI 用来决定要不要标注「本地模板」） */
  let lastLocal = false;

  /* 失败原因说人话，不把 HTTP 状态码丢给用户 */
  function why(err) {
    const m = String((err && err.message) || '');
    if (/abort|timeout/i.test(m)) return 'timeout';
    if (/Failed to fetch|NetworkError|offline/i.test(m)) return 'offline';
    return 'server';
  }

  function chat(messages, opt) {
    const o = opt || {};
    /* 断网就别等了，直接让上层走本地兜底 */
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('offline'));
    }
    const ctl = ('AbortController' in window) ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctl) ctl.abort(); }, o.timeout || 20000);
    const init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages })
    };
    if (ctl) init.signal = ctl.signal;
    return fetch(apiBase() + '/api/ai', init).then(res => {
      clearTimeout(timer);
      if (!res.ok) throw new Error('server');
      return res.json();
    }).then(data => {
      const c = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!c) throw new Error('server');
      return String(c);
    }, err => { clearTimeout(timer); throw new Error(why(err)); });
  }

  /* 从模型返回里硬抠出 JSON（模型偶尔废话） */
  function grabJSON(text, open, close) {
    const s = String(text || '').replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const a = s.indexOf(open), b = s.lastIndexOf(close);
    if (a === -1 || b === -1 || b <= a) throw new Error('没按格式返回');
    return JSON.parse(s.slice(a, b + 1));
  }

  /* 模型没给规矩 JSON 时的兜底：按行/序号把句子捞出来 */
  function linesOf(text) {
    return String(text || '')
      .split(/\r?\n|；|;/)
      .map(x => x.replace(/^[\s\-—·*•\d.、)）(（]+/, '').replace(/["'「」]/g, '').trim())
      .filter(x => x && x.length >= 2 && x.length <= 30 && !/^[\[{）。，,、]$/.test(x));
  }

  function toList(v) {
    if (Array.isArray(v)) return v;
    if (v && Array.isArray(v.steps)) return v.steps;
    if (v && Array.isArray(v.items)) return v.items;
    if (v && Array.isArray(v.list)) return v.list;
    return null;
  }

  /* 本地兜底的三步模板：不假装懂这件事，只给能立刻动的三个动作 */
  function localSteps(title) {
    const t = String(title || '').replace(/[。！？\s]+$/, '');
    const short = t.length > 10 ? t.slice(0, 10) : t;
    return ['找出和「' + short + '」有关的旧文件', '只写最要紧的那一小块', '发给该看的人，先要一句反馈'];
  }

  /* ── 拆步：把「写方案」拆成今天就能开始的第一步 ──
     不是给三段大道理，是给三个「坐下就能动」的动作。 */
  async function breakdown(title, ctxText) {
    const prompt = [
      '把下面这件事拆成能立刻动手的几步。这件事是人一直拖着没做的那种。',
      '硬要求：',
      '1. 第一步必须小到「现在坐下就能做」，5 分钟内能开始，不要出现「准备」「规划」「思考」这种没动作的词。',
      '2. 每步 6–14 个字，动词开头，具体到对象（写什么、发给谁、打开哪个文件）。',
      '3. 给 3 到 4 步，按顺序，最后一步是收尾（交付/发出/归档）。',
      '4. 不要复述原句，不要解释，不要安慰。',
      '5. 严格输出 JSON 数组，不要 markdown：["第一步","第二步","第三步"]',
      '',
      '这件事：' + title,
      ctxText ? '背景：' + ctxText : ''
    ].filter(Boolean).join('\n');
    const text = await chat([
      { role: 'system', content: '你只输出 JSON 数组，不输出任何其他文字。' },
      { role: 'user', content: prompt }
    ], { timeout: 22000 });
    let arr = null;
    try {
      arr = toList(grabJSON(text, '[', ']'));
    } catch (e) {
      arr = toList(linesOf(text));
    }
    const out = (arr || []).map(x => String(x == null ? '' : x).replace(/^[\s\-—·\d.、]+/, '').trim())
      .filter(x => x && x.length <= 30)
      .slice(0, 5);
    if (!out.length) throw new Error('没拆出来');
    lastLocal = false;
    return out;
  }

  /* ── 复盘：从这几天的记录里说一句人话 ──
     不要「你做得很好」，要指出一个具体模式 + 一个具体改法。
     连不上模型时用本地拼一句：宁可朴素，也不给技术报错。 */
  function reviewLocal(f) {
    const o = f || {};
    const done = Number(o.done) || 0;
    const total = Number(o.total) || 0;
    const mins = Number(o.mins) || 0;
    if (!total) return '这周样本太少，下周再看。先把每天最想做完的那一件写下来。';
    const rate = Math.round(done / Math.max(1, total) * 100);
    const busiest = o.busiestBlock ? '最挤的是' + o.busiestBlock : '';
    let tail;
    if (rate >= 80) tail = '量给得合适，下周把最难的那件放早上。';
    else if (rate >= 50) tail = '一半能落地，下周少塞一件，留出缓冲。';
    else tail = '这周塞得比做得快，下周先只定三件要紧的。';
    return `这周写完 ${done}/${total} 件（${rate}%）${mins ? '，实际用了 ' + mins + ' 分钟' : ''}${busiest ? '，' + busiest : ''}。${tail}`;
  }

  async function review(facts, f) {
    lastLocal = false;
    const prompt = [
      '你是一个说话很直、但不刻薄的朋友，看别人一周的记录说一句实话。',
      '规则：',
      '1. 只给一段话，80 字以内，不要分点，不要抬头，不要「加油」。',
      '2. 必须点出一个具体的模式（哪一块最容易堆、估得偏长还是偏短、启动慢在哪天、漏的那类事有什么共同点），要引用数字。',
      '3. 最后给一个具体到动作的建议，不要「提高效率」这种。',
      '4. 如果数据太少，就直接说「这周样本太少，下周再看」，不要编。',
      '',
      '这一周的事实：',
      facts
    ].join('\n');
    try {
      const text = await chat([
        { role: 'system', content: '你只用中文说一段话，80 字以内，不输出 Markdown。' },
        { role: 'user', content: prompt }
      ], { timeout: 25000 });
      return stripMd(text).slice(0, 220);
    } catch (e) {
      lastLocal = true;
      return reviewLocal(f);
    }
  }

  /* Markdown 一律剥干净再上屏 */
  function stripMd(s) {
    return String(s == null ? '' : s)
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[*_`#>~]/g, '')
      .replace(/^\s*[-–—·]\s+/gm, '')
      .replace(/^["「『]|["」』]$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* ── 一句话没听懂时的兜底：让模型只判「这块 + 多久 + 是不是重复」 ── */
  async function sniff(text) {
    const prompt = [
      '用户随手记了一句话，本地规则没判断出时间。只判断下面三件事，别的都不要。',
      '可用时间块：dawn=早上(6-9) am=上午(9-12) noon=中午(12-14) pm=下午(14-18) eve=晚上(18-23)',
      '输出 JSON：{"block":"dawn|am|noon|pm|eve 或 null","est":多少分钟或null,"everyday":true|false}',
      '判断不了就给 null，不要猜。',
      '',
      '这句话：' + text
    ].join('\n');
    const t = await chat([
      { role: 'system', content: '你只输出一个 JSON 对象。' },
      { role: 'user', content: prompt }
    ], { timeout: 15000 });
    const o = grabJSON(t, '{', '}');
    const blocks = ['dawn', 'am', 'noon', 'pm', 'eve'];
    return {
      block: blocks.indexOf(o.block) >= 0 ? o.block : null,
      est: Number(o.est) > 0 && Number(o.est) <= 600 ? Math.round(Number(o.est)) : null,
      everyday: !!o.everyday
    };
  }

  global.AI = {
    localOrganize, remoteOrganize, detectBlock, isPrimary, parseQuick, buildFromRule,
    breakdown, localSteps, review, reviewLocal, sniff, stripMd,
    get lastLocal() { return lastLocal; }
  };
})(window);
