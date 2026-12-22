# 变奏 竞品与机制调研 v16

> 口径：变奏是零依赖纯静态 PWA（`index.html` + `app.css` + `js/*.js` 全局 IIFE + `sw.js` 离线缓存 + `server.mjs` 本地服务），无构建步骤、无 npm 依赖；美术基调「米白纸 / 墨黑 / 一点朱砂红」。文中凡 AI 用法均需一次网络请求（走本地 `/api/ai`），离线不可用；其余机制均为本地可跑。价格、功能以检索日官方页面为准，第三方报价仅作旁证。

---

## 一、已盈利的顶尖同类产品

### 1. Structured（独立开发者，时间轴日计划）
- **真实痛点**：待办清单是一团没有顺序的纸，人要自己判断「现在该做什么」；日程表又太硬，拆不进小事。ADHD/执行力困难人群尤其被两种形态夹在中间。
- **解决机制**：把任务直接铺进一条可视化时间轴（time-blocked timeline），事项、子任务、备注、习惯追踪、专注计时器、小组件、实时活动同屏；收件箱先捕获后整理；Pro 提供日历导入、重复任务、AI 起草一天计划、漏做任务自动重排。
- **收钱方式**：免费下载 + Structured Pro 订阅，含月付、年付与终身买断三档（具体价格以 App Store 当期为准）；官网披露 15M+ 下载、500K+ Pro 用户。来源：https://structured.app/ ；App Store 描述页 https://apps.apple.com/cn/app/structured-%E6%97%A5%E7%A8%8B%E8%A7%84%E5%88%92/id1499198946
- **留存钩子**：① 时间轴一眼看清「下一件」，降低每次决策成本；② 漏做任务自动滚回，不留残缺感；③ 多端同步 + Watch/小组件把任务挂到视线边缘；④ 颜色/图标个性化让列表变成「自己的纸」。

### 2. Sunsama（日计划 + 仪式感）
- **真实痛点**：工具只会存任务，不陪你做「决定今天做什么、下班前怎么收尾」这两件事；上下文在邮件、IM、各个 App 之间割裂。
- **解决机制**：引导式晨间计划流程（逐项拉入任务、给每项估时、排出当天）；引导式晚间收尾（shutdown）：标记完成、决定未完成项去向、滚动到明天；与 Asana/Linear/Notion/Todoist/Gmail/日历等双向集成；付费档含 AI、MCP、Zapier。
- **收钱方式**：无永久免费档；14 天试用（不先填信用卡），Pro 年付约 17 美元/月、月付约 22 美元/月。来源：https://www.sunsama.com/blog/motion-vs-sunsama ；帮助中心 https://help.sunsama.com/docs/setting-up-your-sunsama
- **留存钩子**：① 早晚两段固定仪式把产品嵌进作息，形成习惯回路；② 收尾流程让第二天从「诚实的现状」起步，而不是积压的愧疚列表；③ 集成越多人越走不掉。

### 3. Things 3（一次性买断的设计标杆）
- **真实痛点**：效率工具功能臃肿、界面挡路；用户想要「一小时内把脑子里的事倒出来、摆整齐」的顺滑体验。
- **解决机制**：待办—标题—项目—领域（Area）的 GTD 层级；拖拽排序、日程安排、备注标签；视觉与动效是行业标杆，整套交互克制不抢戏。
- **收钱方式**：每平台一次性买断、无订阅；iPhone 约 9.99 美元、iPad 约 19.99 美元、Mac 约 49.99 美元、Vision 约 29.99 美元，Watch 随 iPhone；Things Cloud 同步免费。来源：https://culturedcode.com/things/support/articles/2803552/ ；价格旁证 https://vyneron.com/en/blog/things-3-pricing-2026
- **留存钩子**：纯粹的审美愉悦与操作顺滑本身就是留存；整理结构清晰，回看历史不混乱；买断制带来口碑传播。

### 4. Todoist（大众待办，freemium 规模）
- **真实痛点**：跨设备记录任务、拆重复事项、做过滤视图和回顾，是长期刚需；用户分散在个人与小团队场景。
- **解决机制**：自然语言快速添加（Ramble 语音/杂乱输入解析）、重复规则、截止日、任务时长、自定义提醒、150 个过滤视图、完整报告历史、自动化；官方 MCP 与 API；AI 任务捕获。
- **收钱方式**：Beginner 免费；Pro 年付 5 美元/月、月付 7 美元/月；Business 8 美元/人·月（年付）或 10 美元（月付）。来源：https://www.todoist.com/pricing?id=3 ；FAQ https://www.todoist.com/help/articles/todoist-plans-pricing-and-billing-faq-Vq2z0HWL6
- **留存钩子**：① 重复规则让任务自动长出来，每天都有东西可做；② 过滤视图沉淀个人工作流；③ 报告历史提供「我这段时间没白过」的证据；④ 多端 + 集成把入口铺开。

### 5. Forest（专注计时 + 游戏化种树）
- **真实痛点**：番茄钟只有数字倒计时，缺少「离开就会损失什么」的约束；专注行为本身没有反馈和成就感。
- **解决机制**：开始专注就种下一棵虚拟树，中途离开 App 树枯死；解锁树种、成就、声音景观；好友共同种树、森林分享；与 Trees for the Future 合作，部分兑换能在真实地球种树。
- **收钱方式**：免费下载 + Forest Plus 订阅（双倍金币、独占树种、季节抢先体验、真实种树额度）；另有宝石/道具内购。来源：官网 https://www.forestapp.cc/ ；App Store 内购清单 https://apps.apple.com/tw/app/forest-%E5%B0%88%E6%B3%A8%E6%A3%AE%E6%9E%97-%E8%AE%80%E6%9B%B8%E5%B0%88%E6%B3%A8%E7%95%AA%E9%90%98/id866450515
- **留存钩子**：① 连续专注形成「森林资产」，舍不得中断；② 收集图鉴驱动复访；③ 社交比拼与分享带来外部约束；④ 真实种树赋予意义感。

### 6. Opal（屏幕时间阻断 + 正向奖励）
- **真实痛点**：手机应用层面的「专注」挡不住 App 本身；用户需要在设定时段内把社交/娱乐 App 拿走，并看到自己分心的代价。
- **解决机制**：阻断名单（按类别预选）、时段会话（Session）、规则（Rule）定时启停、时长上限；实时反馈；里程碑奖励可解锁并分享；屏幕时间报告。
- **收钱方式**：基础免费；Pro 月付 19.99 美元、年付 99.99 美元、周付 9.99 美元、终身 399.99 美元（7 天试用）。来源：https://opalapp.com/trial
- **留存钩子**：① 阻断规则按日程自动生效，产品替你守纪律；② 里程碑收集提供正反馈；③ 时间报告让分心可见；④ 高客单终身档筛出重度自律人群。

### 7. Endel（生成式声音，付费订阅）
- **真实痛点**：歌单和白噪音会听腻、切歌会打断状态；人在专注、放松、睡眠时需要低认知负荷、持续变化且不抓耳的声音环境。
- **解决机制**：Endel Pacific 声音引擎按昼夜节律为底，实时接收时段、自然光、心率、天气、步行步数等输入，现场组合声音层、调制与效果，生成永不重复的 soundscape；另有预先定好起承转合的 Scenario 场景；440Hz 调音，有同行评议研究对比歌单与静音的效果。
- **收钱方式**：7 天试用；月付/年付订阅 + 终身买断（美区终身约 124.99 美元，年付标价区间 34.99–119.99 美元，随促销与地区浮动）。来源：https://endel.io/ ；科学页 https://www.endel.io/science ；价格旁证 https://nervewindow.com/blog/endel-app-review/ ；机制说明 https://endel.zendesk.com/hc/en-us/articles/360011795480-What-is-Endel
- **留存钩子**：① 声音随状态自适应，永远不会「听腻一段录音」；② 睡眠/专注场景高频复访；③ 研究背书降低付费犹豫；④ 跨设备随身，场景从办公室铺到床头。

### 8. Amie（日历 + 待办 + 会议记录 + AI 调度）
- **真实痛点**：日历、待办、会议笔记、邮件跟进分散在多个 App；会后要自己整理行动项、跟进邮件。
- **解决机制**：Google/Apple 日历与待办同屏；AI 聊天可起草跟进邮件、建/改会议、改写摘要、出思维导图、提 Linear 工单；无机器人录音（设备端抓系统音频+麦克风）；菜单栏/小组件、番茄钟、多时区。
- **收钱方式**：免费档（25 次会议记录、不限日历与待办）；Pro 20 美元/月（年付）或 25 美元/月；Business 40 美元/月（年付）或 50 美元/月；7 天试用。来源：https://amie.so/art ；价格旁证 https://www.inferse.com/platforms/amie/ 、https://ellieplanner.com/productivity-copilot/amie-app-pricing
- **留存钩子**：① 会议记录沉淀在产品内，迁移成本高；② AI 动作直接落在日程和待办上；③ 菜单栏常驻抬升打开率；④ 集成链条越长越走不掉。

### 9. Tiimo（ADHD / 神经多样性人群）
- **真实痛点**：执行力困难、ADHD 人群面对空白清单无法启动；需要颜色分明、步骤拆细、有倒计时引导和正向庆祝的规划工具。
- **解决机制**：颜色编码的可视化时间线；AI 把脑暴拆成现实计划、估每步时长、排出当天；预设例程库；专注计时器带平静倒计时；任务开始/暂停；提醒（通知/震动/声音）；完成后小庆祝；小组件、多档案；神经友善课程与社群。
- **收钱方式**：免费档（基础规划、待办、专注计时器、有限 AI 清单、单档案）；Pro 7 天试用后约 7.99 美元/月、79.99 美元/年，或 119.99 美元终身；Pro 解锁 AI 拆解、自定义小组件、高级调度、3000+ 颜色/图标/声音、5 档案。来源：https://www.tiimoapp.com/ ；价格旁证 https://plannedo.com/blog/tiimo-app/ ；App Store 描述 https://apps.apple.com/cn/app/tiimo-%E5%BE%85%E5%8A%9E%E4%BA%8B%E9%A1%B9-%E6%97%A5%E7%A8%8B%E7%AE%A1%E7%90%86-%E6%8F%90%E9%86%92%E4%BA%8B%E9%A1%B9/id1480220328
- **留存钩子**：① 视觉时间线降低启动门槛；② 拆步骤 + 倒计时把「做完」变成一连串小动作；③ 完成庆祝提供即时正反馈；④ 课程与社群形成归属；⑤ 小组件把当天计划挂到桌面。

### 10. Goblin Tools（AI 单点小工具爆火）
- **真实痛点**：一件事看起来太大，大脑直接卡死；需要把「打扫厨房」这种话变成可以抬脚就做的小动作；也有改写语气、判断消息意图、估时、整理脑暴等细碎决策场景。
- **解决机制**：九个互相独立的单功能工具——Magic ToDo（拆步骤，可调「辣度」即拆解粒度）、Formalizer（改写语气/正式度）、Judge（判断消息情绪与意图）、Professor（复杂概念讲明白）、Taskmaster（一步步走完清单不分心）、Consultant（对比选项做决定）、Estimator（估时）、Compiler（杂乱脑暴整理成行动清单）、Chef（用现有食材出菜谱）。网站免登录、无教程、一屏一动作。
- **收钱方式**：网页版全免费；Pro 订阅解锁跨设备同步、清单模板、可分享列表、跨工具历史、自定义 Formalizer 语气/音色。来源：https://goblin.tools/Terms ；工具清单旁证 https://bccampus.ca/articles/using-goblin-tools-with-neurodiverse-MpDwGKp6yF/
- **留存钩子**：① 单点解决一个卡点，即用即走，卡点复发就回来；② 拆解粒度可调，贴合不同任务；③ 模板与历史沉淀在账号内；④ 社群口碑驱动传播。

### 11. Rise（例程规划 + 时间记录）
- **真实痛点**：传统清单不知道你有多少时间、优先级怎么摆；重复的事要反复手动排；计划和实际做了多少对不上。
- **解决机制**：为任何想留时间的事建「活动」，选重复日、次数、单次时长、优先级、文件夹；今天视图看已计划/已完成/剩余可支配时间；按 Apple 日历事件 suggested 剩余场次落点；专注计时可暂停/继续，事后也能补记；Insights 按活动/文件夹看计划与实际对比；Apple Intelligence 可把一句话填成活动；iCloud 同步、无需独立账号。
- **收钱方式**：免费最多 4 个活动；Rise Plus 解锁不限活动。来源：App Store 页 https://apps.apple.com/cn/app/rise-routine-planner/id6745083764 ；独立官网：无来源。
- **留存钩子**：① 计划 vs 实际的对比反馈驱动调整；② 例程自动重复；③ 锁屏/菜单栏/Watch 计时常驻；④ 无账号门槛降低试用摩擦。

### 12. Reclaim.ai（AI 日历副驾，团队调度）
- **真实痛点**：会议挤占深度工作时间；习惯类重复事项找不到稳妥落点；会后没有缓冲；会议冲突靠人盯。
- **解决机制**：后台 AI Agents 持续优化日程——Focus Time 按周目标自动捍卫专注块；Habits 在设定窗口内自动找最佳落点；Buffer Time 在视频会后自动留休息；Smart Meetings 一键把重复会议纳入冲突监控与优先级；Meeting Quality 提醒待回复邀请；调度链接、跨日历同步、分析。
- **收钱方式**：Lite 免费（1 用户、5 agents、1 周调度范围）；Starter 10 美元/席·月（年付）或 12；Business 15 美元/席·月（年付）或 18；Enterprise 22 美元/席·月（年付）。来源：https://reclaim.ai/pricing?r=0 ；帮助中心 https://help.reclaim.ai/en/articles/6405975-how-reclaim-s-pricing-and-plans-work
- **留存钩子**：① 专注块被自动守住，体感价值直接；② 习惯自动找时间，每天有安排；③ 缓冲与会议监控减少事后救火；④ 调度链接 + 团队协作形成组织级粘性。

---

## 二、机制翻译成「零依赖纯前端 PWA 今天能做的东西」

### 1. 降低启动摩擦与注意力残留

**① 单任务沉浸视图（对标 Tiimo / Structured 的专注态）**
- 落地元素：一个全屏 `.focus-panel`，只渲染当前块的一句任务、时长、开始/完成按钮；其余五块折叠成底部细条，背景压暗虚化；底部输入框与顶部导航在沉浸态隐藏。
- 落地函数：`focus.open(taskId)` 锁定当前块、`focus.done()` 盖章回列表、`focus.escape()` 退出；计时用本地 `setInterval`，到点走通知与提示音，不强制打断。
- 成本：纯 DOM + CSS 状态，0 新依赖；主要工作量在视图状态与返回路径。

**② 时间盒与到时反馈（对标 Sunsama 估时、Forest 计时）**
- 落地元素：块内显示预估时长倒计时；进度用朱砂红细线；到时给一声 WebAudio 短提示 + toast「这一格到点了」。
- 落地函数：`timer.start(blockId, minutes)`、`timer.tick()`、`timer.due()`；预估与实际时长已有数据可接。
- 成本：本地逻辑，无网络；提示音用振荡器合成，不打音频素材。

**③ 启动即见今天，收件箱先捕获后整理（对标 Structured / Todoist）**
- 落地元素：打开应用直接渲染五块，不进任何菜单；一句话先进便签堆（收件箱），允许稍后归类。
- 落地函数：`renderToday()` 首屏直出；`inbox.capture(text)` 只落堆不排期；批量面板做事后归类。
- 成本：现有速记与五块视图即可扩展。

**④ 当日收尾仪式（对标 Sunsama shutdown）**
- 落地元素：晚上一个引导流程，逐条处理未完成项：滚到明天 / 放弃 / 记一笔；走完给一句当日复盘。
- 落地函数：`shutdown.start()` 遍历未完成实例，`shutdown.rollover(id)`、`shutdown.drop(id, note)`、`shutdown.summary()` 汇总。
- 成本：本地状态流转；复盘文案可先模板化，AI 兜底润色（需一次网络请求）。

### 2. 完成后的正反馈与记录美学

**① 朱砂印章完成动画（对标 Tiimo 庆祝、Forest 反馈）**
- 落地元素：任务勾完，一枚朱砂方印从上方盖下：`scale 1.25 → 1`、`rotate -4° → 0°`，边缘带轻微噪点缺口；配一声轻叩（WebAudio 短包络）。
- 落地函数：`stamp.render(el, seed)` 用 CSS transition + 少量随机偏移；印章图形用内联 SVG，不引图片。
- 成本：纯 CSS/JS，0 依赖；关键是动画时长控制在 300–450ms，不拖节奏。

**② 可回看的「这张纸」（对标 Forest 森林、Things 记录美学）**
- 落地元素：按天生成一张复盘卡片——米白纸底、墨黑条目、朱砂完成印、当天完成数/专注时长；可在历史里回看，可导出 PNG 分享。
- 落地函数：`review.card(date)` 在 Canvas 2D 上手绘排版；`review.exportPNG()` 导出 dataURL；不引 html2canvas 等库。
- 成本：Canvas 手绘排版，工作量集中在版式；离线可生成，导出图片不依赖网络。

**③ 连续记录与成就痕迹（对标 Forest 图鉴、Opal 里程碑）**
- 落地元素：连续完成天数、本周完成条、习惯落点点阵；用墨迹痕迹而非彩色图表表达。
- 落地函数：`stats.streak()`、`stats.weekBars()`、`rhythm.dotMap(ruleId)`；数据来自本地存储。
- 成本：已有统计模块可接。

### 3. 生成式声音 / 环境音作为功能，而不是装饰

**Endel 的商业逻辑拆解**：它卖的不是音乐文件，而是「持续适配你当前状态、永远在变、不抓耳」的声音环境；付费理由有四——歌单/白噪音会听腻；切歌打断进入状态的过程；声音按昼夜与活动强度自适应；有同行评议研究背书。订阅换无限时长、场景选择、跨设备随身。来源：https://endel.io/ 、https://www.endel.io/science 、https://endel.zendesk.com/hc/en-us/articles/360011795480-What-is-Endel

**变奏今天能做的版本**：
- 合成环境音层：低频 pad（双振荡器 + 低通）、细雨/纸沙声（噪声缓冲 + 带通）、远处钟点（间歇泛音）、白噪（家务/打扫场景）；全部 WebAudio 现场合成，0 音频素材、离线可跑。
- 按块类型切场景：写作/阅读 → pad + 细雨；杂事 → 低音量白噪；睡前 → 单音 pad 渐弱。
- 落地函数：`audio.init()`（首个用户手势解锁 Context）、`audio.scene(name)`、`audio.layer(opts)`、`audio.setVolume(v)`、`audio.stop()`；增益走 ramp，避免爆音与咔哒声。
- 成本：一个约 200–400 行的 `js/audio.js`，0 依赖；参考素材见第三部分 A 类。
- 边界必须写进产品说明：WebAudio 受浏览器自动播放策略约束，需用户先点一下；安卓浏览器后台/锁屏音频不可靠；环境音是体验加分项，不作离线承诺。

### 4. AI 已被验证有效的具体用法（均需一次网络请求，走 `/api/ai`）

不做开放式「AI 助手」，只做 Goblin Tools / Todoist Ramble / Tiimo 已跑通的单点：

1. **一句话拆步骤（Magic ToDo 式）**：选中一条粗任务 → AI 展开 3–6 个小动作，每条可单独勾选；粒度可调（粗/细）。落地函数 `ai.breakdown(task, detail)`。
2. **估时（Estimator 式）**：给每条任务估一个时长，自动填进时间块；落地函数 `ai.estimate(task)`。
3. **脑暴归类（Compiler / Ramble 式）**：粘进多行杂乱输入 → AI 分成「今天 / 稍后 / 等待」，并建议重复节奏；落地函数 `ai.sortInbox(lines)`。
4. **自然语言排期兜底**：本地解析「每周三晚、隔两天」之类常用句；复杂句（如「半个月内挑个空下午」）走 AI 出节奏参数；落地函数 `ai.parseSchedule(text)`。
5. **语气改写（Formalizer 式）**：备注或留言在正式/温和/简短之间改写；落地函数 `ai.rephrase(text, tone)`。
6. **当日小结**：晚上把完成/未完成汇总成一段复盘；落地函数 `ai.dailyReview(events)`。
- 约束：每次调用要有明确入口按钮；离线/失败时回退本地模板，不卡界面；AI 返回只写本地存储，不做账号体系。

---

## 三、可直接复用的开源资产清单

> 体积判断口径：零依赖 PWA 不引整包；优先「单文件/单 SVG 可摘抄」。License 未在页面标注的，发布前必须先核仓库 LICENSE，下面已逐条注明。

### A. 轻量 WebAudio 环境音 / 生成音乐

| # | 资产 | GitHub / 来源 | License | 体积与适配判断 |
|---|---|---|---|---|
| A1 | ambiently：分层环境音 mixer，25 个程序化合成预设（rain/wind/fire/ocean/crickets/birds/clock/vinyl/heartbeat/pad/musicbox/bells/lofi beat），增益 ramp、共享混响、延迟解锁 | https://github.com/abhinandansharma/ambiently | MIT（npm 页明示 MIT © Abhinandan Sharma） | 0 运行依赖；库本身不打包音频素材，dist 为几十 KB 级 TS 产物。适合直接摘抄 mixer 与预设调度模式到 `js/audio.js`，不引 npm 包。 |
| A2 | lofigen：单 HTML 文件 2365 行、0 依赖，种子随机数（Mulberry32）+ 鼓/和弦/lofi 循环调度，可无限生成曲目 | https://tront.xyz/blog/posts/lofigen/ ；源码 GitHub 仓库：无来源 | 页面未标 License，用前核源码 | 参考价值在种子随机与节拍调度；不直接搬运未授权代码。 |
| A3 | Tero Parviainen《JavaScript Systems Music》：Web Audio 重建 Reich/Eno 经典生成音乐作品，循环采样、环境音调度、音符排期 | https://teropa.info/blog/2016/07/28/javascript-systems-music.html ；独立可核 GitHub 仓库：无来源 | 教程示例代码 License 未标注，发布前确认 | 适合学「无循环感」的层叠调度思路；教程早期版本用过 Tone.js，移植时只取原生 WebAudio 部分。 |
| A4 | @simpllyf/ditty：零依赖生成式引擎，lead/bass/pad/arp/drums 按曲式编排 | https://www.npmjs.com/package/@simpllyf/ditty ；GitHub 仓库链接：无来源 | npm 页未标 License，用前核 | 参考曲式编排（主歌/桥段/高潮）；不直接打包。 |

### B. 纸纹 / 水墨 / 噪点（纯 SVG filter 或 Canvas）

| # | 资产 | GitHub / 来源 | License | 体积与适配判断 |
|---|---|---|---|---|
| B1 | `feTurbulence` 标准元素：Perlin 噪声合成云纹/颗粒/大理石，`baseFrequency` 控粗细、`numOctaves` 控层次、`seed` 控随机 | https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/feTurbulence | SVG 标准元素，无单独 License | 内联 data-URI SVG 滤镜，0 额外体积；直接做页面颗粒层，叠在米白纸底上。 |
| B2 | web-visual-fx 噪声演示：`fractalNoise`/`turbulence` 两种类型、频率与八度参数对照 | 演示 https://sunsided.github.io/web-visual-fx/noise ；仓库 https://github.com/sunsided/web-visual-fx | EUPL-1.2 / MIT / Apache-2.0 三选一（npm 页明示 `EUPL-1.2 OR MIT OR Apache-2.0`） | 用来调参数；颗粒取 `baseFrequency≈0.6–1`、`numOctaves=3`；云纹取低频。 |
| B3 | 噪点生成器工具：直接产出可内联的 data-URI SVG 片段（含 `feColorMatrix saturate=0` 去色） | https://we.inc/tools/noise-texture-generator | 工具页未标 License，产出 SVG 技法属标准用法 | 0 体积；可复制其 SVG 字符串进 CSS `background-image`。 |
| B4 | shuimo-core：程序化水墨画/山水/花卉/印章/宣纸生成，输出 SVG 字符串或 Canvas 2D，全部带种子 | https://github.com/JobinJia/shuimo-core | MIT（npm 页明示） | 4 个运行依赖 + Rust/WASM，包体积大，**不适合直接打进零依赖 PWA**；价值是把印章、宣纸、墨山的生成算法思路移植到纯 Canvas2D。 |

### C. 中文字体（离线不依赖 CDN）

| # | 资产 | GitHub / 来源 | License | 体积与适配判断 |
|---|---|---|---|---|
| C1 | Source Han Serif（思源宋体） | https://github.com/adobe-fonts/source-han-serif | OFL-1.1-RFN | 单字重 OTF 约 6MB（旁证 https://fontmeme.com/fuentes/fuente-source-han-serif-jp/ ）；全量绝对不能进离线包，必须子集化。 |
| C2 | Noto Serif SC（google/fonts 镜像） | https://github.com/google/fonts/tree/main/ofl/notoserifsc | OFL-1.1 | 体积与思源宋体同级；同样需子集化。 |
| C3 | fonttools / pyftsubset：子集化工具 | https://github.com/fonttools/fonttools | MIT | 本地工具不进运行时；命令：`pyftsubset 字体.otf --text-file=用字表.txt --flavor=woff2 --output-file=子集.woff2`。参考做法 https://www.jademond.com/tools/chinese-font-subset/ |
| C4 | 子集化体积参考：整包 CJK 约 20MB 级，按字表子集化可压到数百 KB；首屏字集 + `unicode-range` 分包可进一步压到 62KB 级 | https://dev.to/rumu3fen/chinese-web-fonts-are-20-mb-each-heres-how-we-paint-the-first-screen-with-62-kb-4hdo | 文章无独立 License，方法可复用 | 估数：GB2312 一级字集（约 3755 字）子集 woff2 约 300–500KB；再按应用实际用字砍到 100–200KB；标题用子集宋体，正文先用系统栈。 |
| C5 | 系统字体栈论证：Windows 自带 SimSun/NSimSun，macOS 自带 Songti SC；安卓/ChromeOS 无中文衬线，回落系统默认无衬线 | 系统内置字体，无外链 | — | 离线栈写法：`"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif`；不引任何 CDN；在安卓上接受非衬线回落，避免为字体体积牺牲离线性能。 |

### D. 图标 / 印章 / 笔触素材

| # | 资产 | GitHub / 来源 | License | 体积与适配判断 |
|---|---|---|---|---|
| D1 | Lucide：24px 网格线性图标，1800+ | https://github.com/lucide-icons/lucide | ISC | 单 SVG 约 0.3–1KB；零依赖做法是只把用到的图标内联进 HTML/JS，不引整包与字体包。 |
| D2 | Phosphor Icons：6 字重（regular/thin/light/bold/fill/duotone） | https://github.com/phosphor-icons/web | MIT | 只取所需 regular/fill 的 SVG；双色调可做朱砂强调。 |
| D3 | Tabler Icons：7000+ SVG，24px/2px 描边 | https://github.com/tabler/tabler-icons | MIT | 单文件小；适合补 Lucide 缺项，挑少量内联。 |
| D4 | 古汉字印章字 SVG（维基共享，CC0 / 公有领域） | 示例 https://commons.wikimedia.org/wiki/File:匸-seal.svg | CC0 1.0 Universal | 仅作字形与印面参考；不要直接打包来源不明的版权字体文件；朱砂印面图形建议用内联 SVG 自绘。 |

---

## 四、变奏现在最缺的 5 件事（按对用户价值排序）

1. **完成动作的正反馈闭环（印章动画 + 完成记录美学）**：现在勾完只留一条线，用户拿不到「这张纸没白填」的证据，新鲜感一过就不再打开；先做朱砂盖章动画 + 当日复盘卡片。
2. **单任务 / 沉浸视图**：五块同屏把注意力切成碎片，进入一件事后容易被别的块勾走、回不来；需要一个只显示当前任务与计时的全屏态，是专注场景能不能成立的前提。
3. **可离线播放的合成环境音与提示音**：静音 + 素面让启动缺少仪式感；专注/睡前场景需要一个低音量白噪或 pad 作为进入状态的开关，WebAudio 合成即可，不打素材、离线可跑。
4. **AI 单点用法落地**：拆步骤、估时、脑暴归类这三件已被 Goblin Tools/Todoist 验证有效；现在能力页存在但没有成型入口，用户不知道按哪个钮，能力闲置等于没有；先做「选中任务 → 拆步骤」一个闭环。
5. **当日收尾仪式（shutdown）**：未完成项没有明确去向，第二天面对残留列表会产生挫败感并流失；需要一个「滚到明天 / 放弃 / 记一笔」的收尾流程，把每天结束得干净，第二天才愿意回来。
