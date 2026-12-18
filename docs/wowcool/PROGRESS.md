# 进度与待办

2026-12-18 快照。**本地核实**指在本机检查了工作区、路径或实现。**历史记录**来自此前开发和发布结果，尚未在本轮重新验收。**建议**留给下一次任务决定。先读 [交接首页](HANDOFF.md)。

## 下一批建议

按风险排序，当前均未授权执行。小批改动分开验收。

1. **酷评多来源互补**。从 `works/show` 的主条目解析及 `WorkSyncService` 写入入手。上轮《葬送的芙莉莲》Bangumi 关联行有制作信息，NeoDB 主行为空，已单独补主行。后续同步仍可能覆盖。还需验证主条目 castData 为空数组时，能否正确回退到可见关联条目的角色。设计持久、可追溯的按字段合并，保护锁定字段（包括人工留空）、隐藏来源、不同季度与跨媒介作品。验收需从主 ID 和关联 ID 均可见相同有效资料，重复同步不退化、不重复计分，解除关联后不残留错误归属。
2. **加载诊断**。前次双端并行首访有资料区等候超过 24 秒，延长等待后成功。分别测冷暖缓存、串行与双端并行，区分 HTML、语言包、脚本、作品接口、图片代理及客户端渲染。记录耗时分布、超时重试和导航取消，验证慢源不阻塞标题、评分和正文。未确认瓶颈，不能把放宽超时当修复。
3. **历史补库**。先统计可见主条目、关联行、锁定项及各类型缺失率；在副本试跑，验证后再另行安排在线小批次。限速、断点续跑、失败退避，保留前值与回滚办法。分类型抽查新增和旧作品，比较有效覆盖率、重复和错配。上轮只补了代表样本，不能声称全库完成。
4. **人物与卷册**。区分虚构角色、演员、配音、导演与作者。演职人员姓名已有，独立人物页和可靠头像仍待完善。漫画、小说在来源确认存在卷册关系后再做分卷封面与跳转。无可靠关联时保留文字资料和阅读记录。
5. **持续验收**。检查 MkStreamingNotesTimeline 新帖按钮在自定义主题下的对比度与颜色变量。真机键盘与安全区、多账号与跨端进度隔离、断网恢复、旧标签页兼容、长列表内存。大型合并前复跑 [内测十条流程](../wowcool-beta.md)，并核对线上版本源码与归档版本差异。

## 酷评地图

**本地核实。** 以下前端相对 `packages/frontend/src/pages/`，服务端相对 `packages/backend/src/`，接口目录 `server/api/endpoints/works/`。

| 路径或流程 | 文件和核对重点 |
|---|---|
| /works、/works/peers | kuping.vue、kuping-lookup.vue、kuping-recommendations.vue、kuping-sidebar.vue，discover、lookup、search、recommendations、peers |
| /works/:workId | kuping-work.vue 组合 ratings、distribution、episodes、cast、essays、alerts、progress 等组件。show.ts 先解析关联再取资料；保留评论定位、剧透保护和来源链接 |
| /works/:workId/characters/:characterId | kuping-character.vue、kuping-face.vue、misc/work-cast.ts；角色资料、关联作品、角色讨论。勿把声优与角色混为一个人物 |
| /works/library、/works/calendar | kuping-library.vue、kuping-journal.vue、kuping-calendar.vue，library、update-library、calendar、score-history。游客验证登录引导和返回 |
| /works/ranking、/works/awards | kuping-ranking.vue、kuping-awards.vue，ranking、awards、award-vote。核对样本量、无评分、投票资格和时段 |
| 采集 | core/WorkSyncService.ts、misc/work-source.ts、work-schedule.ts、work-cast.ts、models/CommunityWork.ts、WorkSync.ts。分开验证发现、刷新、目录可见性、排期和角色 |

- 分类资料复用 `mediaInfo`，当前采集按中文标签和「 · 」组合，限制 320 字符。前端 `kuping-media.ts` 解析并本地化，保留旧纯文本。改格式前检查搜索、榜单、预览、管理端人工锁定及非中文界面。不要把截断文本当完整人物关系表。
- 电影和电视剧显示地区、片长或季数、类型、演职人员。动画有制作、导演、原作、编剧、角色和分集。游戏有开发、发行、平台、个人时长、日期与章节。漫画、小说、图书按来源显示作者、绘者、出版、卷话数或 ISBN 和页数。阅读话数不进入影视集数。
- `kuping-progress.vue` 使用 `i/registry/get-all` 和 `i/registry/set`，独立域 `wowcool.kuping.progress`，作用域包括规范化作品 ID。按平台分键，无平台使用 progress。与兴趣库、观影追集、评分历史分别保存。继续关注平台别名变更、无平台转多平台、权限与并发覆盖。
- 同步按每个来源的 hours 与 nextRun 调度，失败退避。仅按需查询与启用自动同步不同。已有条目按 syncedAt 轮转，每轮取两条候选并可能优先修复缺图缺年份。不要据此推断全部作品的刷新周期。

## 本地归档验收

2026-12-18，业务提交 `d4465e4b04c9`。原 124 个已跟踪改动和 15 个未跟踪业务文件已纳入版本控制，连同本轮调整的两个测试文件共 141 个文件，未随本次归档部署。下方清单保留用于追溯。

- Node 24.22.3、pnpm 12.24.0。隔离配置重新生成 SDK，核对没有额外差异。全量构建、类型检查、语言校验、SDK API 报告、Lint、SPDX、locale 安全检查通过。前端类型检查首次耗尽默认堆，增大该进程堆后通过。
- 新建本地数据库跑完 397 条迁移，角色迁移回退再重放，两次检查无待补 DDL。前端 680 项、SDK 19 项通过。后端单测首轮通过 1096 项，本地 Meilisearch 补启后搜索套件 32 项通过（16 项为重测），另单跑两项默认跳过的基准，共覆盖 1114 项。
- 后端端到端串行复跑 42 个文件，1486 通过、2 跳过、19 待实现。初跑暴露旧断言与本站展示规则冲突，另有并行测试环境干扰。修订 move.ts，分别核实旧关系延迟迁移与本站模式即时隐藏。修订 profile-counts.ts，分别验证数据库原始计数及主页可见数。隔离双站联邦回归 9 个文件，99 通过、13 跳过。跳过和待实现项不计入通过。
- 本地浏览器使用构建产物与模拟接口。登录门槛、酷评 7 类详情覆盖 7 个视口；手机和桌面另测实时更新、断线补拉、个人主页、收藏与图标。旧图标探针改查实际使用的日历和图书图标。未访问正式站。

## 仓库同步结果

2026-12-18，远端 `custom` 已从 `b1061c198d65` 快进至首批文档提交 `c8a2b3e413e0`，含上述业务提交。已核对远端提交号及 GitHub Actions 的具体步骤。Locale（运行 50274886999）和 API report (misskey.js)（运行 50274887004）均成功，仅观察到这两项推送工作流。此后仅补记本次验收结果。未创建标签，未连接正式服务器。

## 上次发布验收记录

**历史记录，非本次重跑。** 分类详情第一批在 2026-12-18 发布。前端 680 项、后端来源与角色单测 16 项、社区端到端 66 项通过，构建、前后端类型与交付检查通过。浏览器隔离数据覆盖 7 类型 × 7 视口，含平台切换、保存与刷新。正式站游客 390 和 1440 两档共 14 次复查通过。登录测试使用隔离账号与模拟接口，未验证真实线上登录写入或真机。首次等待超时见上方。

样本为《葬送的芙莉莲》《黑神话：悟空》《星际穿越》、电视剧《三体》《来自深渊》《刀语》、图书《三体》。动画复查保留 28 集及 16 个角色。电视剧和图书同名可作防错配样例。七部作品含一部的关联与主记录分开补齐。

## 早期开发索引

**历史范围，非逐项结案证明。** 早期审查清单在本地 `output/wowcool-review-9428bc4120/WowCool-issues.csv` 和同目录 WowCool-review.html。下列编号按 CSV 的原始阶段分组，后续有跨阶段返工。旧建议与最新产品取舍冲突时查 [长期决策](DECISIONS.md)。

| 原阶段 | 编号 | 已开展的工作和回归重点 |
|---|---|---|
| 1 核心障碍 | W01–03、05–07、09、13–15 | 多账号草稿、换行、保存、关注空流、审批与已读、热点口径、断网限流、消息防重复 |
| 2 高频路径 | W04、08、11、16–17、19–20、26–29、31–32、38 | 游客回流、媒体筛选、兴趣引导、漫画阅读、收藏与互动、评论定位、关键词、举报和消息待办 |
| 3 品牌与信息架构 | W10、12、18、25、33–35、40–41 | 访客首页、推荐与发现、主题、个人页、设置与后台、双端导航和弹层 |
| 4 社区生态 | W21–24、30 | 内容排序、创作者曝光、同好、活动及分集讨论、评论可见防灌水；后续征稿、授权画册和治理反馈 |
| 5 性能与验收 | W36–37、39、42 | 媒体加载、长列表、聊天引用、横屏与软键盘，弱网、升级演练和候选版串测 |
| 6 上线准备及后续 | 追加专项 | 权限、隐私、反滥用、邮件、R2、回收、第三方同步、运行可靠性、邀请内测、导航精简与本地化 |

后续持续改动还包括关注与广场自动更新、阅读中提示、重连补拉、公告已读和登录门槛。检查 `use-live-feed.ts`、`utility/paginator.ts`、SDK streaming 与消息流，避免编辑、看图、选中文字时页面跳动。

## 归档前文件清单

**归档前历史快照，已入库。** 基线 b1061c198d65。124 个已跟踪文件修改（+2699 / -763），另有 15 个未跟踪文件，暂存区为空。以下只列业务快照，不含本次文档。当前清单用 `git status --short --untracked-files=all` 重新获取，`git diff` 看不到未跟踪文件。

| 范围 | 已改 / 新增未跟踪 | 重点 |
|---|---:|---|
| backend | 28 / 4 | 公告、用户关系和统计、导入与列表、Feed、作品同步、角色、搜索与详情、测试 |
| frontend | 90 / 11 | 导航、时间线、图标、聊天、读位、公告、游客路由、个人、发现、酷评和测试 |
| locales、i18n | 3 / 0 | ja-JP.yml、自定义四语覆盖、生成的 locale.ts |
| misskey-js | 3 / 0 | autogen/types.ts、src/streaming.ts、test/streaming.ts |

以下 15 个文件在归档前未跟踪，现已收录（相对 packages/）。

- `backend/migration/1797579371405-WorkCast.js`
- `backend/src/misc/community-profile.ts`
- `backend/src/misc/work-cast.ts`
- `backend/test/unit/WorkCast.ts`
- `frontend/src/composables/use-live-feed.ts`
- `frontend/src/pages/kuping-cast.vue`
- `frontend/src/pages/kuping-character.vue`
- `frontend/src/pages/kuping-distribution.vue`
- `frontend/src/pages/kuping-episodes.vue`
- `frontend/src/pages/kuping-face.vue`
- `frontend/src/pages/kuping-media.ts`
- `frontend/src/pages/kuping-progress.vue`
- `frontend/src/pages/login-required.vue`
- `frontend/src/utility/announcement-read.ts`
- `frontend/test/unit/announcement-read.test.ts`

角色迁移新增 castData、castSearch、castIds，down 会删列。先核实数据库迁移历史及备份，勿盲目重放。最后一批分类资料复用现有字段，与之前的角色迁移分开理解。
