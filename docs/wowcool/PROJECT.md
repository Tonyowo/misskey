# WowCool 项目地图

WowCool（哇酷）基于 Misskey 深度定制，面向中国大陆中文兴趣用户。核心路径是发现作品和创作、找到同好、互动、记录与持续讨论。覆盖动漫、电影、剧集、漫画、小说、游戏、音乐、图书、同人、绘画、COS、摄影和日常。社区处于邀请内测阶段。酷评是站内作品库及评价板块。

## 从哪里查

路径相对仓库根目录。用文件名定位后读相关函数，避免全仓扫描和加载整个生成目录。

| 模块 | 起点 |
|---|---|
| 页面和访问控制 | `packages/frontend/src/router.definition.ts`、`router.ts`、`pages/login-required.vue`、`lib/nirax.ts` |
| 导航、布局、动态流 | 同目录下 `ui/universal.vue`、`ui/visitor.vue`、`ui/_common_/`、`navbar.ts`、`pages/timeline.vue`、`composables/use-live-feed.ts` |
| 发帖与互动 | `components/MkPostForm.vue`、`MkNote.vue`、`MkNoteDetailed.vue`、`utility/get-note-menu.ts` |
| 个人与消息 | `pages/my.vue`、`pages/user/`、`pages/chat/`、`components/MkChatHistories.vue` |
| 酷评 | `pages/kuping*.vue`、`pages/kuping-media.ts`，接口见 [酷评地图](PROGRESS.md#酷评地图) |
| 服务端 | `packages/backend/src/` 下的 `core/`、`server/api/endpoints/`、`models/`、`misc/`、`queue/` |
| 数据与客户端 | PostgreSQL、TypeORM、Redis、后台任务、流式推送；`packages/backend/migration/`、`packages/misskey-js/` |
| 翻译与主题 | `locales/ja-JP.yml`、`packages/i18n/src/custom-locale-overrides.ts`、`packages/frontend-shared/themes/` |

## 本地工作流程

1. 以 [AGENTS.md](../../AGENTS.md) 为准。动前端或后端先读对应的 [前端技能](../../.claude/skills/working-on-frontend/SKILL.md) 或 [后端技能](../../.claude/skills/working-on-backend/SKILL.md)，交付前读 [交付技能](../../.claude/skills/shipping-misskey-change/SKILL.md)。涉及 Issue 或 PR 再查相关技能。
2. 核对 `.node-version` 和根 `package.json`。本次快照指定 Node 26.13.1、pnpm 12.24.0。检查本机实际版本。启动应用或测试之前确认数据库、Redis、邮件、对象存储均隔离，后台任务不会操作生产数据。
3. 不手改日语之外的 locale YAML，四语自定义覆盖沿用现有结构。改翻译后在 `packages/i18n` 运行 `pnpm generate && pnpm build`。不手改自动生成类型。新代码按所属包许可证加头，已合并迁移保持原样。
4. 根据变更选择下面的检查，在根目录执行。旧工作区有存量改动，先区分本轮影响。不得将历史测试结果当成本轮通过。

| 变更 | 最小验证参考 |
|---|---|
| 前端 | `pnpm --filter frontend typecheck`、`pnpm --filter frontend test --maxWorkers=3`、`pnpm --filter frontend build`，交互再走浏览器 |
| 后端 | 隔离的 `.config/test.yml` 就绪后，`pnpm --filter backend typecheck`，在 backend 包内运行 `pnpm test --run test/unit/WorkSource.ts test/unit/WorkCast.ts` 或最近用例 |
| 社区端到端 | 在 backend 包内运行 `pnpm test:e2e --run --maxWorkers=1 --hookTimeout=120000 --testTimeout=90000 test/e2e/community-upgrade.ts` |
| 接口元数据、请求、响应 | `pnpm build-misskey-js-with-types`，核对 SDK 生成差异 |
| 实体或迁移 | 全新时间戳迁移包含 up/down，隔离库 `pnpm --filter backend check-migrations` 确认没有待补 DDL |
| 交付 | `git diff --check`、`node scripts/check-spdx.mjs`、`node scripts/check-shipping.mjs --base HEAD`。跨提交验收换用实际基线。按技能执行对应审查，不自行改 CHANGELOG |

完整发布另见 [部署交接](DEPLOYMENT.md)。不要依赖旧会话临时脚本、终端会话、内存变量或测试账号仍然存在。
