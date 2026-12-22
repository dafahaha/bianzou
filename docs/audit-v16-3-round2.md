# 变奏 v16.3 第二轮对抗审计报告

- 审计日期：2026-12-22（Asia/Shanghai）
- 审计对象：线上 `https://dafahaha.github.io/bianzou/`（commit `126cd5c`，GitHub Pages）；本地同源 `E:\变奏工具`（`node server.mjs`，http://localhost:5173，`/api/info` 返回 port 5173、hasKey true、sync true）
- 审计方式：只读审计，未修改 `js/`、`app.css`、`index.html`、`sw.js`，未部署；探针脚本留在本会话工作区，未写入仓库；截图留档 `screenshots/audit2/`
- 上轮报告：`docs/audit-v16-round1.md`；语料报告：`docs/corpus-report.md`
- 说明：本机为 Windows + PowerShell 7，Bash 不可用；浏览器驱动为 `tools/cdp.mjs` 与自写 CDP 探针。CDP 偶发在页面未解析完就执行 `--eval`（读数 `readyState=loading`、`scripts.length===1`），本轮遇到一次 `controller=false`，已用轮询探针复测区分「未接管」与「抓取太早」，见 §1.3。

---

## 1. 总判决

**判决：不建议直接推给真实用户；可以给内测朋友用，但不具备公开推广条件。**

理由（全部来自本轮实测，不是复述上轮结论）：

1. **上轮 P0 的部署一致性问题确实修好了**：线上 12 个 script 含 `paper.js`，`paper.js` 200；线上 `ai.js` 20117 字符、`ui.js` 117359 字符，与本地逐字一致；空态四条示例在线上首屏可见。离线刷新在本地与线上均通过（0 失败请求，资源 `transferSize=0`）。
2. **但上轮 P1 里有两项没有闭环**：通知/提示音开关改了不生效（N2），「放下」项仍被周统计与流水计入完成（N3）。前者是首用就会踩到的功能失效，后者是数据口径长期失真。
3. **本轮新打出一个高频误判**：人民币「块」被时长正则当成「半小时一格」，记价格/买菜/午饭会得到离谱预估（N1）。
4. **执行力机制仍然缺席**：30 秒首屏看不到相对 Todoist / 滴答清单的硬约束或回看优势；差异点（印章、入静、环境声、收摊）全在二级流程里。这是产品层面最该先补的一件事，不是再加模块。

自检四套全绿（§2），解析语料 621 条全过；但绿的是规则引擎本身，口语复合句仍会落脏碎片（见 §4 N5）。

### 1.1 本轮实测基线

| 项 | 本地 | 线上 | 测法 |
|---|---|---|---|
| 首屏 readyState | complete | complete | CDP `Runtime.evaluate` |
| script 数量 | 12 | 12 | `document.scripts.length` |
| 空态示例 | 4 条（喝水 每天 / 背单词 早 1,3,2,4 / 买菜 下午 / 体检 半个月内） | 同左 | `.de-chips b` 文本 |
| SW 接管 | controller=true，缓存键 `bianzou-v16-3` | 首访轮询后 controller=true，缓存键 `bianzou-v16-3` | 自写探针轮询 `navigator.serviceWorker.controller` + `caches.keys()` |
| 断网刷新 | complete，12 script，0 失败请求，资源全 0 传输 | 同左 | `Network.emulateNetworkConditions` 断网后 `Page.reload` |
| 首访压缩传输总量 | — | 约 106KB（16 个资源，`icon-192` 命中缓存为 0） | `performance.getEntriesByType('resource').transferSize` 求和 |
| 本地源码体积 | JS 合计 280,266 字节；`app.css` 35,421 字节；`index.html` 4,342 字节 | — | `Get-ChildItem` 求和 |

### 1.2 线上/本地一致性核对

逐字比对：`ai.js` 本地 20117 字符 / 线上 20117 字符；`ui.js` 本地 117359 字符 / 线上 117359 字符；标记位 `reviewLocal`、`stripMd`、`openShutdown`、`seal-acts`、`data-sd` 线上均存在。`icons/icon-192.png`、`icon-512.png`、`apple-touch-icon.png`、`favicon-64.png`、`manifest.webmanifest` 均 200。上轮 P0「线上缺 paper.js、空态引导缺失」**确认已修**。

### 1.3 关于「controller=false」的判定说明

标准 `cdp.mjs` 等待 3.5s 读线上首页，`navigator.serviceWorker.controller` 为 false。自写探针在同一浏览器内轮询最多 10 次（每 800ms），首访 3.5s 后 controller 仍为 false，再经轮询变为 true，缓存键 `bianzou-v16-3`。结论：**这是首访 SW 注册→安装→激活→`clients.claim` 的时机问题，不是 SW 未接管**；断网刷新由已激活的 SW 从缓存回包，实测无白屏。

---

## 2. 自检三件套（实跑命令与结果）

| 命令 | 实测结果 |
|---|---|
| `node tools/test.mjs` | **135 passed, 0 failed** |
| `node tools/corpus-test.mjs` | **621 passed, 0 failed**（`tools/corpus.json` 顶层 `items`） |
| headless Edge 打开 `http://localhost:5173/tools/uitest.html`，读 `#out` | **80 passed, 0 failed** |
| `node tools/cdp.mjs "http://localhost:5173/tools/soundtest.html" --click "#runBtn" --wait 2000 --eval "document.querySelector('#out').textContent"` | **18 passed, 0 failed** |

本轮未改动 `test.mjs`、`corpus-test.mjs`、`corpus.json` 及任何测试夹具。

---

## 3. 上轮修复验证表

判定分三档：**真修好** / **部分修好** / **没修好（含修出新问题）**。行号为本地源码行号，线上同源。

| 上轮编号 | 问题 | 本轮判定 | 实测证据 |
|---|---|---|---|
| 2.2（P0） | 线上缺 paper.js、空态引导缺失、源码与部署不一致 | **真修好** | 线上 12 script 含 paper.js；`paper.js` 200（6495 字符）；空态四示例在线上可见；ai/ui 字符数逐字一致（§1.2） |
| 1.3-A（P1） | JSON 损坏静默清空并覆盖坏数据 | **部分修好（修出缺口）** | 坏 JSON `{broken json!!!` 实测：主键被空状态覆盖，原文另存 `bianzou.v1.corrupt-<ts>`（store.js:94-100），app.js:41-46 弹人话提示。**缺口**：合法 JSON 但结构不符（数组 `[1,2,3]`）通过 `typeof object` 校验，不写备份键、不报 error（见 N6） |
| 1.3-B（P1） | localStorage 写满无声丢改动 | **真修好（有残留）** | 探针令 `setItem` 抛错：`saveNow()` 返回 false，`lastError()==='quota'`（store.js:116-126）；app.js:47-51 轮询 toast。残留：错误标记读后即清，提示去重逻辑脆弱（N7） |
| 1.2-A（P1） | 通知/声音开关切换后不生效，要重启 | **没修好** | 设置页 data-sw 分支只对 `syncOn` 调 Sync，`notify`/`sound` 不调 `Notify.start/stop/sync`（ui.js:2230-2238）；且 `Notify.sync` 误读 `Store.modOn('notify'/'sound')`，MODULES 无此 id，want 恒 true（notify.js:157-163）。详见 N2 |
| 4.2-A（P1） | AI 拆步/复盘失败抛状态码、无本地兜底 | **真修好** | 拆步失败走 `AI.localSteps`（ui.js:507、519）；复盘走 `reviewLocal`（ai.js:514-550）；`lastLocal` 标记上屏「本地拼的 · 没连上模型」（ui.js:1411） |
| 4.3-D（P1） | 同步 baseURL 丢子路径 | **真修好** | sync.js:19-24 取 `location.pathname` 目录；线上实测 baseURL=`https://dafahaha.github.io/bianzou`，本地=`http://localhost:5173` |
| 1.4-A（P1） | 触屏命中区 <44px | **部分修好** | `icon-btn` 44×44（css:94）、`dot-hit` 44px（css:158）、开关 44px（css:282）、输入/主按钮 44px（css:202/211）；但 `.chip`（便签入口）仍 30px 高（css:78-84），见 N15 |
| 1.4-B（P1） | 键盘焦点不可见 | **真修好** | css:101-103 `:focus-visible` 2px 朱砂描边 + 2px offset |
| 1.4-C（P1） | 禁用页面缩放 | **真修好** | index.html:5 仅 `width=device-width, initial-scale=1, viewport-fit=cover`，无 `maximum-scale` / `user-scalable=no` |
| 1.4-D（P1） | 次要文字对比度不足 | **真修好** | 实测 WCAG 对比度（自写亮度公式，见 §5.7）：浅色 `--ink-3` 4.64:1、`--ink-2` 7.11:1；深色 `--ink-3` 6.59:1、`--ink-2` 8.37:1；`--ink-4` 2.34（浅）/3.31（深），仅用于线/虚线/删除线，不承载文字 |
| 3.1（P1） | 入静内容空洞，无步骤/预估/用时 | **真修好** | 实测入静面板：标题「回复客户邮件」、sub「估 30 分」、elapsed「刚刚开始」（focus.js:160-165、198-203）；WakeLock 失败有提示（focus.js:192-196）；`say` 走 `UI.toast`（focus.js:273-283）。截图 `screenshots/audit2/focus.png` |
| 3.3 / 3.2 / 3.4（P2） | 放下项计入完成；印章/流水口径偏差 | **部分修好** | 印章 `dayStats` 已排除 dropped（实测 1/3，放下 1 单列，`seal-dropped.png`）；但 `stats()` 周统计仍计入 dropped（实测 total 3、done 2），`openDayline` 把 dropped 当做完（实测图例「做完 2」、放下项 `on:true`）；0% 且有条目时导出按钮仍可用（N3、N4） |
| 1.1-A（P2） | 环境音/提示音上下文不释放 | **没修好** | `Sound.dispose` 全项目无调用方（grep 仅 sound.js:643 定义）；Notify 的 AudioContext 在 `stop()` 不 close（notify.js:152-154）。见 N8 |
| 1.1-B（P2） | 同步 debounce 定时器未清 | **真修好** | sync.js:96 `stop()` 内 `clearTimeout(deb)` |
| 1.2-B（P2） | Focus.say 绕过 toast | **真修好** | focus.js:273-283 统一走 `UI.toast` |
| 1.3-C（P2） | 导入备份错误分层不足 | **没修好** | store.js:987 仍单一「格式不对」，不区分文件损坏 / 非本工具备份（N12） |
| 1.5-A（P2） | SW 缓存名硬编码、离线拿旧壳 | **真修好** | `sw.js` 顶部 `V='bianzou-v16-3'`；activate 删除旧键；断网刷新 0 失败 |
| 1.5-B（P2） | 首访离线无壳 | **没修好** | index.html 无内联骨架 / noscript；首访未装 SW 时离线仍是浏览器默认离线页（代码级判定，未做首访离线注入复测，见 N9） |
| 4.2-B（P2） | `AI.sniff` 死代码 | **没修好** | ai.js:566 定义、590 导出，全项目无调用方（N10） |
| 4.3-A（P2） | 拆步返回结构容错窄 | **部分修好** | `toList` 兼容裸数组 / `{steps}` / `{items}` / `{list}`（ai.js:463-469）；失败按行兜底 `linesOf`（ai.js:456-461、501） |
| 4.3-B（P2） | 复盘 Markdown 剥不干净 | **真修好** | ai.js:555-563 统一剥 `*_#>~`、列表符、引号并折叠空白 |
| 4.3-C（P2） | 超时无离线预判 | **真修好** | ai.js:425-427 `navigator.onLine===false` 直接 reject |
| 3.5（P2） | 环境声不联动、无渐止 | **没修好** | 5 场景仍手动开关；无定时渐止；`Sound.dispose` 未接调用（与 `docs/plan-v17.md` v17-5 计划一致，本轮不重复展开） |
| 3.4（P2） | 流水与印章功能重叠 | **没修好** | 两个入口仍并存（计划 v17-2 合并为当日纸） |

---

## 4. 本轮新发现

每条按「现象 → 复现路径（文件行号 / URL / 步骤）→ 后果 → 改法 → 严重度」给出。所有解析输出来自自写 Node 探针，在 vm 沙箱内加载 `almanac.js / rhythm.js / store.js / ai.js`，直接调 `AI.parseQuick`；数据口径探针在同一沙箱内跑 `Store.load/addNote/placeEntry/toggleDone/updateEntry/dayStats/stats`。

### N1　「块」把人民币价格误判成时长（P1）

**现象**：带量词「块」的价格句子被时长正则吃掉，换算成「半小时一格」写进 `est`。

实测探针输出：

| 输入 | 解析结果 | 说明 |
|---|---|---|
| `价格 15 块` | `est=450`（7.5 小时） | 15×30 分 |
| `晚饭 20 块` | `est=600`（10 小时） | 20×30 分 |
| `3 块蛋糕` | `est=90` | 3×30 分 |
| `午饭 15 块` | `est=450` | 15×30 分 |
| `工资 8000 块` | `est=null` | 8000×30 超 720 上限被丢弃，反而侥幸正确 |
| `买 3 个苹果` / `跑 5 公里` / `读 20 页书` / `买 2 斤橘子` / `读第 3 章` | 数字保留在标题，`est=null` | 这些量词未误判，正常 |

**复现路径**：`js/ai.js:301` 时长单位白名单 `小时|钟头|分钟|分|h|H|格|块`；`js/ai.js:305` `/格|块/` 走 `v×30`。探针：`AI.parseQuick('价格 15 块')`。

**后果**：买菜、午饭、记账是高频录入场景；预估用时被写成离谱值（7.5 小时、10 小时），进入条目展示、周统计与入静 sub 行，用户若不手动改，完成度对比（预估 vs 实际）全歪。不阻断记录、可改，故不定 P0。

**改法**：时长单位去掉「块」，只留「格」表示半小时间格；若要保留口语，要求「块」前为「一/半/几」且后不接货币语境；价格量词（个/斤/块/杯/页/公里）一律不进时长正则。

**严重度：P1。**

### N2　通知 / 提示音开关在设置页改了不生效（P1）

**现象**：设置页「弹窗通知」「提示音」两个开关切换后，提醒定时器不随动；`Notify.sync` 的判定键也用错了。

**复现路径**：
- `js/ui.js:2230-2238`：data-sw 分支只在 `k==='syncOn'` 时调 `Sync.restart()/stop()`；`notify`、`sound` 只 `Store.set` + `renderMore()`，不碰 Notify。
- `js/notify.js:157-163`：`const want = Store.modOn('notify') || Store.modOn('sound')`；而 `Store.MODULES`（store.js:45-66）只列能力模块（focus/ink/shutdown/dayline/ambience/float/if/...），没有 `notify`/`sound`；`modOn` 对未登记 id 返回 `undefined !== false` → `true`，**want 恒为 true，sync 永远不会 stop**。
- 启动路径 `js/app.js:38`：仅当 `settings.notify || settings.sound` 才 `Notify.start()`。

**后果**：
1. 开机时两个开关都关，进设置后打开 → 定时器从未启动，到点不响；
2. 开机时开着，进设置关掉 → 定时器不清空（`check` 虽早退 `notify.js:128`，但 20s 空转仍在）；
3. `sync()` 本身在任何状态下都判定为「要开」。

这是上轮 1.2-A 的残留：补了 `Notify.stop/sync` 两个函数，但设置页接线和判定键都没对上。

**改法**：① data-sw 分支对 `notify`/`sound` 调 `Notify.sync()`；② `notify.js:159` 改为 `Store.setting('notify') || Store.setting('sound')`，与 `check()`/`fireBlock()` 读的键（`st.notify`/`st.sound`）一致。

**严重度：P1。**

### N3　「放下」项仍计入周统计与流水（P2）

**现象**：印章口径已修，但周统计 `stats()` 与流水 `openDayline` 仍把 `dropped:true` 当完成。

**复现路径（本地与线上各跑一遍，结果一致）**：播种 3 条——A 做完、B 放下（`done:true, doneAt:null, dropped:true`）、C 未动。

- `Store.dayStats(today)`：`{total:3, done:1, dropped:1, open:1}` —— 印章口径正确。
- `Store.stats(昨天,明天)`：`total:3, done:2` —— **B 被计入 done**；`byBlock` 里下午块 `done:1` 也是 B。
- `openDayline`：图例「做完 2 / 没动 1」；行态 `B` 为 `on:true`（`dayline-dropped.png`）。

**代码位置**：`js/store.js:540` `list.filter(e => e.done)` 未排 `dropped`；`js/ui.js:1739` `done: !!e.done`、`ui.js:1743` `done = list.filter(e => e.done).length`。

**后果**：周报「做完多少」夸大；流水把「主动放下」和「真正做完」画成同一种实心点，二级视图口径与印章矛盾。

**改法**：`stats()` 过滤 `!e.dropped`；dayline 行态与图例统一用 `e.done && !e.dropped`；分母分子三处（印章 / 周统计 / 流水）共用一个判定函数。

**严重度：P2。**

### N4　0% 完成度且有条目时，印章导出 / 分享仍可用（P2）

**现象**：3 条全未做、`fill=0` 时，「存成一张图」「发出去」按钮未隐藏（实测 `actsHidden=false`）；导出的是一枚 0% 印面。截图 `screenshots/audit2/seal-zero.png`。

**复现路径**：`js/ui.js:1688` 仅 `!st.total`（一条都没有）时隐藏按钮；`fill=0` 未禁。

**改法**：`fill===0` 时置灰两按钮并给一句「今天还没落事」；印面低完成度保留角标残痕即可。

**严重度：P2。**

### N5　解析：相对日期词覆盖不足，标题留脏碎片（P2）

探针用自拟口语（非仓库用例）逐条打 `AI.parseQuick`，问题分六组：

**(a) 未识别的相对日期 / 周期词**

| 输入 | 结果 | 问题 |
|---|---|---|
| `下个月体检` | 整句保留，`dateOffset=null` | 「下个月」未进 SYN_DATE |
| `下个月10号还款` | 整句保留 | 同上 |
| `月底还信用卡` / `月底前把方案发出去` | 整句保留 | 「月底」未识别 |
| `半年后复查` | 整句保留 | 「半年后」不匹配 `N 天后` |
| `每月15号交房租` | `rule.interval=30`，标题留 `15号交房租` | 月内日（15 号）未解析；规则从今天起 30 天漂移，不等于每月 15 号 |

**(b) 当晚 / 次日早晨词未识别**

| 输入 | 结果 |
|---|---|
| `买牛奶 今晚` | 标题 `买牛奶 今`，`dateOffset=null`，仅落 `eve` |
| `明早八点出发` | 标题 `明 出发`，`dateOffset=null`，钟点落 `dawn` |
| `明晚看电影` | 标题 `明 看电影` |
| `今夜写日记` | 整句保留 |

**(c) 「N 时间后」被当时长，标题留「后」**

| 输入 | 结果 |
|---|---|
| `半小时后提醒我` | `est=30`，标题 `后提醒我` |
| `两小时后回邮件` | `est=120`，标题 `后回邮件` |

**(d) 频率被当时长**

| 输入 | 结果 |
|---|---|
| `每半小时喝水` / `每半小时走路` | `est=30`，标题留 `每 喝水` / `每 走路` |

**(e) 标题收尾残留单字**

| 输入 | 残留 |
|---|---|
| `本周三开会` | 标题 `本`（weekDay=3 正确） |
| `上班前发邮件` / `早八点前出门` | 标题留 `前` |
| `1 小时 20 分写方案` | 只认第一段 `est=60`，标题留 `20 分写方案`（复合时长未合并） |
| `隔一天刮胡子` | `interval=1`；「隔一天」语义应隔天（=2） |

**复现路径**：`js/ai.js:172-345` 各正则；SYN_DATE 表在 ai.js 顶部；`laterM`（267）只认「天」不认「小时/分钟」；时长正则（301）先于「N 时间后」参与匹配。

**后果**：口语句落进标题的脏碎片（今/明/前/后/本/每），影响列表观感与排序；急事项（下个月、月底）拿不到日期锚点，只能进便签堆。

**改法**：① SYN_DATE 补「今晚/明早/明晚/今夜/下个月/月底/半年后」；② 先匹配「N 小时后 / N 分钟后」这类相对时点，再走时长；③ 标题收尾清理残留单字；④ 复合时长合并求和；⑤「隔一天」按隔天处理。

**严重度：P2。** 不丢条目，但首用口语录入的干净度不够。

### N6　结构型坏 JSON 不做备份，直接被空状态覆盖（P2）

**现象**：可解析但结构不符的 JSON（数组、缺 `entries/items` 的对象）不走 corrupt 备份分支。

**复现路径**：探针 `localStorage` 写入 `[1,2,3]` 后 `Store.load()`：返回 `entries=0`，`lastError()` 为空，无 `corrupt-<ts>` 备份键。代码 `js/store.js:82-93`：`if (!p || typeof p !== 'object') throw` 对数组放行；随后 `Array.isArray(p.items)` 缺省为 `[]`。

**后果**：一次 schema 错位、外部改写或手工编辑就把历史抹掉且无留底；上轮 1.3-A 只兜住了「JSON 语法坏」，没兜住「结构坏」。

**改法**：校验 `p.entries`/`p.items` 为数组，不符同样走 corrupt 备份分支再落空状态。

**严重度：P2。**

### N7　配额 / 损坏错误标记读后即清，提示链路脆弱（P2）

**现象**：`Store.lastError()` 读完即清（store.js:129 `const v = lastErr; lastErr = ''; return v`）；`app.js:41` 启动时读一次就把标记清掉，`app.js:47-51` 每 5 秒轮询读到的已是空值。探针模拟配额写满：`saveNow()` 返回 false、`lastError()==='quota'`，但启动后的轮询不再补提示；只有后续又一次保存失败重新置位时才会再弹一次。

**复现路径**：store.js:116-129；app.js:41、47-51。

**后果**：① 启动前发生的配额/损坏，用户只看到启动那一次 toast，之后界面不再提醒，容易以为已经存上；② 去重完全依赖这个 getter 读后即清，启动读取与轮询读取共用同一标记，顺序敏感；③ 同一会话同类错误没有显式的「只弹一次」状态位。

**改法**：错误分两级——已展示过的错误在会话内不重复弹；启动标记与轮询标记分开存；导出备份或成功落盘后显式重置。

**严重度：P2。**

### N8　声音上下文仍无释放路径（P2）

**现象**：`Sound.dispose`（sound.js:643）全项目无调用方；`Notify` 的 `AudioContext` 在 `stop()` 不 close（notify.js:152-154）。

**复现路径**：grep `dispose()` / `Sound.dispose` / `visibilitychange`，js 目录内仅定义处命中。

**后果**：安卓后台挂住 WebAudio 节点与振荡器，耗电、被系统回收风险；切场景也不释放旧节点。

**改法**：页面隐藏时 dispose / close，回到前台再 init；场景切换先停旧节点。对应 `plan-v17.md` v17-5。

**严重度：P2。**

### N9　首访离线仍无壳（P2，代码级判定）

**现象**：`index.html` 无内联最小骨架、无 noscript 提示；SW 仅在首次联网访问后安装。未装 SW 时首访离线，浏览器只能给默认离线页。

**复现路径**：通读 `index.html` 全文；本轮未做「清空 SW + 断网注入」的运行时复测，标注**未验证**。

**改法**：内联一行标题 + 一句「第一次要联网打开一次」；SW 装过之后离线由缓存回包（已实测通过）。

**严重度：P2。**

### N10　`AI.sniff` 仍是死代码（P2）

`ai.js:566` 定义、`590` 导出，`ui.js` 无入口调用；能力开关也没给位置。接入口或删除，二选一。

### N11　`openAction` 闭包仍持有旧条目引用（P2）

`js/ui.js:394` `const e = Store.state.entries.find(...)` 缓存进闭包；后续回调虽以 `e.id` 落库（内部重取），但渲染读的是闭包旧对象的 `steps/primary/actual` 等字段。上轮 1.2-C 未改。改法：回调开头按 id 重取条目，取不到就关面板。

### N12　导入备份错误仍单一「格式不对」（P2）

`js/store.js:987` 不区分文件损坏、非本工具备份、版本过旧；导入前也无条数预览。对应上轮 1.3-C。

### N13　纸纹开销量化：约 998KB 字符串驻留内存，启动双烘（P2）

**实测数字（本地与线上同一探针，自写 CDP）**：

| 指标 | 本地 | 线上 | 测法 |
|---|---|---|---|
| 浅色 data URI | 516,342 字符 / 516,342 字节（≈504KB） | 同左 | `TextEncoder().encode(Paper.url('light')).length` |
| 深色 data URI | 482,262 字符 / 482,262 字节（≈471KB） | 同左 | 同上 `Paper.url('dark')` |
| 写入 `<html>` inline style | 516,349 字符（含 `url(...)` 包装） | 同左 | `getPropertyValue('--paper-img').length` |
| 导航 → 双主题烘焙完成 | 140ms | 1095ms（网络主导） | `addScriptToEvaluateOnNewDocument` 记 `Paper.ready` 时刻 |
| 主题切换耗时 | 首切 13.5ms、二次 2.9ms | 14.4ms / 2.8ms | 切换后强制 `offsetHeight` 重排，`performance.now()` 差值 |
| JS 堆（headless） | used 8MB / total 11MB | — | `performance.memory` |

**要点澄清**：data URI 由 `paper.js` 运行时烘焙生成，**不进网络下载**（线上传输量里看不到这 516KB）；代价是内存与启动 CPU。`paper.js:187-189` `Promise.all([bake('light'), bake('dark')])` 双主题 upfront 烘焙；`body` 用 `background-attachment:fixed`（css:39），滚动不重绘；入静纸复用同一 URI（focus.js:99）。

**风险**：低端安卓上 512×512 两张烘焙 + 固定背景，本轮 headless 未见卡顿，但缺真机数据；双主题字符串合计约 998KB 常驻 JS 堆。

**改法建议（非阻断）**：只烘焙当前主题，另一主题懒烘；或纸纹降级为轻量噪点 SVG / CSS 渐变；深色由浅色图做色相偏移复用，避免第二张完整烘焙。

**严重度：P2。**

### N14　闲聊 / 求助句仍被建成便签（P2）

探针：`今天天气怎么样` → 标题「天气怎么样」落今日；`麻烦帮我看一下这个报错`、`谢谢` 原样落成条目。这是上轮缺陷 8（闲聊句拦截）的残留，本轮未做。

### N15　`.chip` 便签入口命中区仍 30px（P2）

`js/ui.js` 顶栏 `.chip`（css:78-84）高 30px、字号 12.5px；这是高频入口，未达 44px。其余图标 / 按钮已达标（见 §3 1.4-A）。

---

## 5. 五个新功能的真实使用判断

走查方式：本地起 `node server.mjs`，CDP 播种后逐条打开面板，读 DOM 快照并截图；线上同源复核口径。截图均在 `screenshots/audit2/`。

### 5.1 入静（focus.js）——可用，第一版骨架补齐

- **实测路径**：播种「回复客户邮件 · 下午 · 估 30 分」→ `Focus.open(id)` → 面板标题「回复客户邮件」，sub「估 30 分」，呼吸点下方「刚刚开始」，底部「做完了 / 先出去」（`focus.png`）。
- **验证点**：sub 行承载第一步 / 预估 / 注记（focus.js:160-165）；已用时计时（198-203）；WakeLock 不可用走 catch 提示（192-196）；退出路径明确（`先出去` / `Focus.close()` 释放 wake、停声）。
- **判断**：相比上轮「只剩标题和呼吸点」，本轮补到了可专注的最小形态；仍缺多步进度联动（子步骤完成后回写），但不构成阻断。
- **遗留**：环境声联动与渐止未做（N8 / 3.5）。

### 5.2 今日之印（ink.js）——可用，口径在印章侧正确

- **实测路径**：1 做完 / 1 放下 / 1 未动 → `UI.openSeal()`：「今天做完 1 / 3 件 · 放下 1 · 印泥落 33%」，篆刻印面渲染（`seal.png`、`seal-dropped.png`）。
- **验证点**：`dayStats` 排除 dropped，放下单列；日期字「十二月 廿二」由 `D.cnDate` 生成。
- **问题**：0% 且有条目时导出按钮未禁（N4）；与流水入口重叠（3.4，计划 v17-2 合并）。

### 5.3 收摊（ui.js openShutdown）——闭环最完整，实测走通

- **实测路径**：2 条未动 → 面板「收摊 1/2 · 回复客户邮件 · 下午·估 30 分」，三选一「挪到明天 / 先留着 / 放掉这次」，底部「剩下的全挪到明天」（`shutdown-1.png`）；逐条挪走后总结「做完 1 件，挪走 2 件」配朱印（`shutdown-2.png`）。
- **判断**：文案不指责用户（「没做完不算失败」），去向明确，是五个功能里流程闭环最完整的一块。
- **遗留**：批量「全挪到明天」无撤销；放下项在周统计 / 流水口径仍混入（N3）。

### 5.4 一天的流水（openDayline）——可视化成立，口径有偏差

- **实测路径**：播种后打开 → 竖向 6→23 时日线，实心点 / 空点，图例「做完 1 · 没动 0」，底部「存成一张图 / 发出去」（`dayline.png`）。
- **问题**：放下项被画成做完（N3，`dayline-dropped.png`）；空日子打开仍是 toast 提示，无面板空态（上轮 3.4 残留）；只回放当天，不回答「时间花得值不值」。

### 5.5 环境声（sound.js）——离线合成成立，仍是最实的差异点

- **实测路径**：`UI.openAmbience()` → 5 场景（雨 / 炉火 / 风过竹林 / 夜 / 古琴）+「关掉」，音量 70%；点「雨」后 `Sound.ok=true`、`state=running`、`_activeCount=3`、`scene=rain`，toast「放起来了 · 雨」（`ambience.png`）。
- **验证点**：纯 WebAudio 现场合成，无音频文件、不联网；`soundtest` 18 项全过。
- **问题**：不随任务类型 / 时间段联动；无定时渐止；`dispose` 无调用方（N8）。

### 5.6 解析规则回归验证（上轮已修项复测）

上轮 corpus-report 第 7 节列的解析缺陷，本轮用自写句子复测，确认仍修好的部分：

| 场景 | 输入 | 实测结果 | 判定 |
|---|---|---|---|
| N 天后不被「N 天内」抢 | `三天后复查` / `两天后取快递` | `dateOffset=3` / `2`，未进 floatDays | 已修好 |
| 「天天」不误吃「今天天气」 | `今天天气真好` | `rule=null`，未生成每日规则 | 已修好 |
| 隔天 | `隔天吃药` | `rule.interval=2` | 已修好 |
| 每周三 | `每周三下午打球` | `rule.cycle`，`offsets=[3]`，块落 `pm` | 已修好 |
| 每周 N 次 | `每周3次健身` / `每周 2 次健身` | `rule.random.perWeek=3` / `2` | 已修好 |
| 每月 | `每月交房租` | `rule.interval=30` | 已修好 |
| 双周 | `每两周买一次菜` | `rule.interval=14` | 已修好 |
| 时长 | `半小时交表` / `写方案 2 小时` / `交电费 30 分钟` / `跑个步 20分钟` / `开会 1 小时` / `睡前看书半小时` / `读一刻钟` | `est=30 / 120 / 30 / 20 / 60 / 30 / 15` | 已修好 |
| 钟点落块 | `7:40起床` → dawn；`下午 4 点取快递` → pm；`晚上九点半给妈打电话` → eve；`后天早上买早饭` → dateOffset=2、dawn | 块与日期一致 | 已修好 |
| 数字任务名不被当时长 | `买 3 个苹果` / `跑 5 公里` / `读 20 页书` / `买 2 斤橘子` / `读第 3 章` / `今天先写 3 页` / `每天喝 8 杯水` | 数字留在标题，`est=null` | 已修好 |
| 序列节奏 | `背单词 1,3,5 早上` / `背单词 早 1,3,2,4` | `rule.sequence.seq=[1,3,5]` / `[1,3,2,4]` | 已修好 |

未修好 / 新冒出来的误判集中在 N1、N5，不与上表重复。

### 5.7 对比度测法说明

对比度按 WCAG 2.x 相对亮度公式手算：`sRGB` 值先做线性化（≤0.03928 除以 12.92，否则 `((v+0.055)/1.055)^2.4`），再按 `0.2126R+0.7152G+0.0722B` 求亮度，比值 `(L1+0.05)/(L2+0.05)`。浅色底 `#FAF8F3`、深色底 `#151413`；`--ink-4` 两处比值 2.34 / 3.31 均不达正文 AA，但 CSS 与代码里只用于线、虚线、删除线和未选中圆点，不承载文字，本轮不计为缺陷。

### 5.8 五功能总体判断

| 功能 | 可用 | 闭环程度 | 主要遗留 |
|---|---|---|---|
| 入静 | 是 | 最小闭环 | 步骤联动、声音渐止 |
| 今日之印 | 是 | 单日凭证 | 0% 导出未禁、与流水重叠 |
| 收摊 | 是 | 最完整 | 批量撤销、口径联动 |
| 一天的流水 | 是 | 记录向 | 放下项口径、空态 |
| 环境声 | 是 | 差异点最实 | 联动、渐止、上下文释放 |

五个功能都能走通，没有死路；但除收摊外，其余四个对「今天该干什么、干不完怎么办」的直接贡献有限，偏记录与审美。

---

## 6. 一句话产品判断

**30 秒首屏感受不到相对 Todoist / 滴答清单的执行力优势；当前能对外讲的差异是本地优先、离线、隐私不出端、纸墨审美与合成环境声，而排程约束、回看模式、跨端沉淀都比成熟工具薄。**

实测首屏（`home-local.png`、`home-online.png`）：日期干支 + 「好/一般/差」状态 + 四条示例 + 五条空时间带 + 底部输入框。印章藏在页眉小图标，入静 / 环境声 / 收摊都在菜单二级；新用户第一眼看到的是「又一个待办清单，格子还比别人少」。对比依据：滴答有优先级 / 标签 / 过滤 / 历史报告，Todoist 有自然语言录入 / 重复规则 / 跨端；变奏没有优先级约束、没有周回看、没有跨端同步（仅可选自建端点）。

需要补一句公允的：变奏在「不联网也能用」这一侧确实做扎实了——本地规则引擎瞬时解析、离线缓存回包、环境声与提示音零素材合成、数据默认不出端；这些是 Todoist / 滴答这类账号制工具主动放弃的方向。问题不在审美与隐私做得不够，而在执行力主链条上缺一环：用户记完一条之后，没有任何东西替他决定「今天只做这些、做完才算过完」。

**最该先加的一个机制：「今天三件」硬约束。**

理由（来自本轮证据，不是照搬路线图）：
1. 当前五块空带不强迫用户做选择，便签堆可以无限堆积（`Store.inbox()` 无上限引导）；
2. 收摊按「还有 N 件」结算，没有「今天只做这些」的边界；
3. 印章完成度分母是当天全部条目，三件底线做完和十件做三件视觉上区分不开；
4. 入静面板一次只承一件，但前面没有机制保证「被选中的就是最重要的那件」。

具体形态（与 `plan-v17.md` v17-1 对齐）：每天从已有条目立三件为底线，立满即止；收摊按三件结算（做完几件 / 挪走几件 / 放下几件）；首屏 30 秒内就能看到「今天的三件」这个别处清单没有的硬结构。先补约束，再补回看；美学件保持现状即可，不要再加新模块。

---

## 7. 下一轮最该做的 5 件事（总表）

| 优先级 | 事项 | 对应问题 | 验收信号 |
|---|---|---|---|
| 1 | 修两个首用误判：通知/声音开关接线（N2）；时长单位去掉「块」（N1） | N2（P1）、N1（P1） | 开关切换后 `Notify` 定时器随动；`买菜/午饭/价格` 类句子 `est=null`，语料补对应用例 |
| 2 | 统一完成口径：`stats()` / dayline 排除 dropped；0% 印章禁导出 | N3、N4 | 放下项在周统计、流水、印章三处一致显示；`fill=0` 时按钮置灰并有提示 |
| 3 | 解析补相对日期词与碎片清理：今晚/明早/明晚/今夜/下个月/月底/半年后；`N 小时后` 优先于时长；复合时长合并；清残留单字 | N5 | 自拟口语句标题无脏碎片；语料 621 不回归，新增用例落 `tools/corpus.json` |
| 4 | 数据可靠性补漏：结构型坏 JSON 留底；错误 toast 去重；导入错误分层与预览 | N6、N7、N12 | 数组 / 缺字段 JSON 也写 corrupt 备份键；同会话同类错误只弹一次；导入前显示条数与版本 |
| 5 | 上「今天三件」执行力机制：三条底线 + 立满即止 + 收摊按三件结算 | §6 产品判断 | 新用户 30 秒内能完成「写一件 → 立进三件之一 → 打勾」；uitest 增「立满三件后第四个被拒」用例 |

**遗留观察项（不阻断，排期跟随 v17）**：N8 声音上下文释放与渐止、N9 首访离线骨架、N10 `sniff` 死代码、N11 面板闭包旧引用、N13 纸纹双烘内存、N14 闲聊句拦截、N15 `.chip` 命中区、环境声 / 印章流水入口合并。

---

## 附：本轮实据留档

- 截图（`E:\变奏工具\screenshots\audit2\`）：`home-local.png`、`home-online.png`、`focus.png`、`seal.png`、`seal-dropped.png`、`seal-zero.png`、`shutdown-1.png`、`shutdown-2.png`、`dayline.png`、`dayline-dropped.png`、`ambience.png`。
- 探针脚本在本会话工作区，未写入项目仓库：解析对抗探针（三轮）、store 脏数据 / 配额 / 口径探针、SW 离线探针、纸纹性能探针、五功能走查探针、杂项口径探针。
- 复跑命令：本地 `node server.mjs`（5173）；`node tools/test.mjs`；`node tools/corpus-test.mjs`；CDP `node tools/cdp.mjs "<url>" [--click "sel"] [--wait ms] [--eval "expr"] [--shot "path.png"]`。
- 未验证项已在文中标注：N9 首访离线骨架为代码级判定，未做清空 SW + 断网注入复测；N13 纸纹卡顿缺真机数据，仅有 headless 数字。
