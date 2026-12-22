// 语料测试：对 corpus.json 里的真实句子跑 AI.parseQuick，比对人工标注的期望
// 沿用 tools/test.mjs 的 vm + localStorage shim 写法，完全离线
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(import.meta.url), '..', '..');

/* ── 与 test.mjs 一致的沙箱 ── */
const ctx = {
  window: {}, console, Date, Math, JSON,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {}
};
ctx.window = ctx;
ctx.global = ctx;
vm.createContext(ctx);

for (const f of ['js/almanac.js', 'js/rhythm.js', 'js/store.js', 'js/ai.js']) {
  vm.runInContext(readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}

const { AI } = ctx;

/* ── 载入语料 ── */
const corpus = JSON.parse(readFileSync(path.join(root, 'tools', 'corpus.json'), 'utf8'));
const items = corpus.items || [];

/* 解析结果是否为「纯便签」：没有任何时间/规则/块信息 */
function asChat(p) {
  return !p.rule && p.dateOffset == null && p.weekDay == null && p.floatDays == null && p.block == null;
}

/* ── 逐条比对 ── */
const failures = [];
let pass = 0, fail = 0;
const catStat = {}; // 分类命中率

for (const it of items) {
  const raw = AI.parseQuick(it.text);
  const p = raw || { title: '', block: null, dateOffset: null, weekDay: null, rule: null, est: null, floatDays: null };
  const exp = it.expect || {};

  const checks = [];
  if (exp.block != null) checks.push(['block', p.block, exp.block]);
  if (exp.hasRhythm != null) checks.push(['hasRhythm', p.rule != null, exp.hasRhythm]);
  if (exp.est != null) checks.push(['est', p.est, exp.est]);
  if (exp.isChat != null) checks.push(['isChat', asChat(p), exp.isChat]);

  const bad = checks.filter(([, got, want]) => JSON.stringify(got) !== JSON.stringify(want));
  const ok = bad.length === 0;

  if (ok) pass++; else {
    fail++;
    failures.push({
      text: it.text,
      source_url: it.source_url,
      categories: it.categories,
      expect: exp,
      actual: {
        title: p && p.title,
        block: p && p.block,
        dateOffset: p && p.dateOffset,
        weekDay: p && p.weekDay,
        rule: p && p.rule,
        est: p && p.est,
        floatDays: p && p.floatDays,
        isChat: p ? asChat(p) : null
      },
      mismatch: bad.map(([k, got, want]) => `${k}: 期望=${JSON.stringify(want)} 实际=${JSON.stringify(got)}`)
    });
  }

  for (const c of it.categories) {
    catStat[c] = catStat[c] || { pass: 0, total: 0 };
    catStat[c].total++;
    if (ok) catStat[c].pass++;
  }
}

/* ── 输出：总体解析率 ── */
const total = items.length;
const rate = total ? Math.round(pass / total * 1000) / 10 : 0;
console.log(`语料总数: ${total}`);
console.log(`总体解析率: ${pass}/${total}（${rate}%）`);

/* ── 输出：分类命中率 ── */
const rows = Object.entries(catStat)
  .map(([cat, s]) => ({ cat, pass: s.pass, total: s.total, rate: s.total ? Math.round(s.pass / s.total * 1000) / 10 : 0 }))
  .sort((a, b) => a.rate - b.rate || b.total - a.total);

console.log('\n按分类命中率（从低到高）：');
for (const r of rows) {
  console.log(`  ${r.cat.padEnd(12)} ${String(r.pass).padStart(3)}/${String(r.total).padStart(3)}  ${r.rate}%`);
}

/* ── 最弱 5 类 ── */
const weakest = rows.slice(0, 5);
console.log('\n最弱的 5 类：');
for (const r of weakest) console.log(`  ${r.cat}（${r.rate}%，${r.pass}/${r.total}）`);

/* ── 失败样本明细 ── */
console.log(`\n失败样本（${fail} 条）：`);
for (const f of failures) {
  console.log(`\n• ${f.text}`);
  console.log(`  分类: ${(f.categories || []).join('、')}`);
  console.log(`  期望: ${JSON.stringify(f.expect)}`);
  console.log(`  实际: ${JSON.stringify(f.actual)}`);
  console.log(`  不符: ${f.mismatch.join('；')}`);
  console.log(`  来源: ${f.source_url}`);
}

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
