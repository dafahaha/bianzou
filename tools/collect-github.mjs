// 一次性采集脚本：从 GitHub 公开 issue/PR 标题收集真实任务语言
// 仅在收集阶段联网；harness（corpus-test.mjs）完全离线
import { readFileSync, writeFileSync } from 'node:fs';

const UA = 'bianzou-corpus-collector';

const KEYWORDS = [
  // 中文任务动词
  '修复', '增加', '优化', '支持', '清理', '整理', '更新', '部署', '测试', '重构',
  '提醒', '备份', '提交', '导出', '统计', '搜索', '打包', '配置', '文档', '迁移',
  '完善', '补充', '核对', '重命名', '排序', '过滤', '校验', '同步', '发布', '监控',
  '调试', '升级', '精简', '归档', '打印', '翻译', '注释', '格式化', '压缩', '排查',
  '还原', '合并', '拆分', '裁剪', '回收', '归档', '通知', '安排', '记录', '复盘',
  // 英文任务动词
  'fix', 'add', 'update', 'remove', 'cleanup', 'refactor', 'deploy', 'backup',
  'document', 'improve', 'rename', 'sort', 'filter', 'validate', 'sync', 'release',
  'upgrade', 'extract', 'import', 'export', 'check', 'review', 'clean', 'reorganize'
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function searchOne(kw) {
  const url = `https://api.github.com/search/issues?q=${encodeURIComponent(kw + ' in:title')}&per_page=30&sort=updated`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' } });
  if (!res.ok) {
    console.warn('  http', res.status, kw);
    return [];
  }
  const data = await res.json();
  return (data.items || []).map(it => ({
    text: String(it.title || '').trim(),
    source_url: it.html_url,
    source_kind: it.pull_request ? 'github-pr' : 'github-issue'
  }));
}

const seen = new Set();
const out = [];
for (let i = 0; i < KEYWORDS.length; i++) {
  const kw = KEYWORDS[i];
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
    console.log(`[${i + 1}/${KEYWORDS.length}] ${kw}: +${added} (total ${out.length})`);
  } catch (e) {
    console.warn('  err', kw, e.message);
  }
  if (i < KEYWORDS.length - 1) await sleep(7000);
}

writeFileSync('tools/.collect-github.json', JSON.stringify(out, null, 2), 'utf8');
console.log('github total', out.length);
