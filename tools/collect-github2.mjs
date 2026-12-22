// 第二轮定向采集：时间/频率/时长/称谓/口语/疑问等弱覆盖维度
import { readFileSync, writeFileSync } from 'node:fs';

const UA = 'bianzou-corpus-collector';
const QUERIES = [
  // 相对时间
  '明天', '后天', '下周', '月底', '今晚', '明早', '三天后', '今天', '本周',
  // 时段
  '上午', '中午', '下午', '晚上', '睡前', '上班前', '饭后', '饭前', '早晨', '夜里',
  // 频率
  '每天', '每日', '每晚', '每周', '每月', '隔天', '隔几天', '工作日', '周末', '双休',
  // 时长
  '半小时', '半小时后', '两小时', '1小时', '30分钟', '1.5小时', '20分钟', '5分钟',
  // 数量
  '2个', '3个', '买', '写2000字', '3斤', '2瓣', '1杯',
  // 称谓/口语/疑问
  '老王', '张姐', '孩子', '客户', '同事', '老板', '同学', '朋友', '爱人',
  '帮忙', '顺便', '麻烦', '看看', '收拾', '请教', '咨询', '建议', '希望',
  '能不能', '要不要', '怎么', '求助', '老哥', '姐', '搞一下', '弄完', '去趟', '打个电话'
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function searchOne(kw) {
  const url = `https://api.github.com/search/issues?q=${encodeURIComponent(kw + ' in:title')}&per_page=30&sort=updated`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' } });
  if (!res.ok) { console.warn('  http', res.status, kw); return []; }
  const data = await res.json();
  return (data.items || []).map(it => ({
    text: String(it.title || '').trim(),
    source_url: it.html_url,
    source_kind: it.pull_request ? 'github-pr' : 'github-issue'
  }));
}

const seen = new Set(JSON.parse(readFileSync('tools/.collect-github.json', 'utf8')).map(x => x.text.toLowerCase()));
const out = [];
for (let i = 0; i < QUERIES.length; i++) {
  const kw = QUERIES[i];
  try {
    const rows = await searchOne(kw);
    let added = 0;
    for (const r of rows) {
      const t = r.text.replace(/\s+/g, ' ');
      if (t.length < 3 || t.length > 60) continue;
      const k = t.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ ...r, text: t });
      added++;
    }
    console.log(`[${i + 1}/${QUERIES.length}] ${kw}: +${added} (total ${out.length})`);
  } catch (e) { console.warn('  err', kw, e.message); }
  if (i < QUERIES.length - 1) await sleep(6500);
}
writeFileSync('tools/.collect-github2.json', JSON.stringify(out, null, 2), 'utf8');
console.log('github2 total', out.length);
