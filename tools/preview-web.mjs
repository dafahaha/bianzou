// 临时预览：抽取网页清单条目
const urls = [
  'https://m.gmw.cn/2025-10/07/content_1304175896.htm',
  'http://www.xuhuibao.com/html/2026-04/27/content_116_19485568.htm',
  'https://gymdone.com/zh-Hans/blog/workout-plan-template',
  'https://www.jetstarmove.com.tw/knowledge/moving-checklist/',
  'http://wsjkw.hebei.gov.cn/zcfg2/415356.jhtml'
];

function strip(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&middot;/g, '·')
    .replace(/\s+/g, ' ');
}

for (const u of urls) {
  const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const text = strip(await r.text());
  const parts = text.split(/[•·–—\-*|,，;；、]/).map(s => s.trim()).filter(s => s.length >= 2 && s.length <= 40 && /[一-龥A-Za-z]/.test(s));
  console.log('\n===', u, 'parts:', parts.length);
  console.log(parts.slice(0, 30).join(' | '));
}
