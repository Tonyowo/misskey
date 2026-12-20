# 酷评历史补库本地演练

2026-12-18，`custom` 基线 `83992d0a28`。仅处理本地隔离副本和本机已有来源缓存。未连接正式站、未请求第三方、未改同步调度。未取得完整历史数据库，下面的缺失率仅描述样本。

## 数据和结果

- 旧发现页快照 13 条和旧详情 1 条，按来源 URL 去重后共 14 个主条目。其中 6 个分类资料为空，缓存能补《星际穿越》和《葬送的芙莉莲》2 个，剩余 4 个缺少对应缓存。快照没有完整的后台锁定和隐藏状态。
- 另从本机历史资料构造 5 个主条目和 1 个关联条目，刻意留空分类资料，并锁定图书《三体》的空值。根据旧详情的关联 URL 重建《葬送的芙莉莲》的 Bangumi 关联。所有统计均基于重建样本。发现页没有完整角色数据，不据此估算角色缺失率。
- 8 份 Bangumi / NeoDB 详情原始缓存全部复用现有解析器。预览和写入一致，7 行仅变更 `mediaInfo` 和 `searchText`，对应 6 个主条目。电视剧《三体》补入地区、季数和演职信息，图书仍空。动画的主行和关联行各自补入自己的来源。未改评分、标签、关联和同步时间。

| 类型 | 可见主条目 | 试跑前分类资料空缺 | 试跑后空缺 |
| --- | ---: | ---: | ---: |
| 动画 | 2 | 2 | 1 |
| 电影 | 3 | 3 | 2 |
| 电视剧 | 2 | 2 | 1 |
| 游戏 | 3 | 1 | 0 |
| 漫画 | 2 | 1 | 0 |
| 小说 | 2 | 1 | 0 |
| 图书 | 1 | 1 | 1 |
| 音乐 | 4 | 0 | 0 |
| 合计 | 19 | 11（57.9%） | 5（26.3%） |

空缺按详情互补后的非空值计算，旧纯文本也算有资料。样本主行封面、年份、简介和影视总集数原本均非空。这里没有验证资料完整性或全库错配率。

## 重现方法

使用 Node 24.22.3 和已构建的 backend。在本机隔离 PostgreSQL 中准备名为 `kuping_copy_*` 的专用 schema，内含当前结构的 `community_work` 副本，保留原 ID、来源、关联、锁定、隐藏和搜索字段。不要用视图或外部表指向原库。缓存目录每个文件是一份原始详情 JSON，文件名为 `bangumi-数字ID.json` 或 `neodb-22位UUID.json`。工具仅接受回环 IP，直接使用配置中的数据库端口和用户名，不依赖线上服务。

以下示例在 `packages/backend` 目录执行。更换为实际的隔离配置、schema 和缓存目录。默认预览不建任务，不写作品。

```sh
export MISSKEY_CONFIG_YML=test.yml
schema=kuping_copy_example
cache=/path/to/local/cache
node scripts/audit_work_details.mjs "$schema"
node scripts/backfill_work_details.mjs --schema "$schema" --run sample1 --cache "$cache"
node scripts/backfill_work_details.mjs --schema "$schema" --run sample1 --cache "$cache" --apply --limit 2
node scripts/audit_work_details.mjs "$schema"
node scripts/backfill_work_details.mjs --schema "$schema" --run sample1 --rollback
```

- 首次写入冻结该 run 的候选 ID 和 URL，仅纳入有对应缓存文件、可见且非待审的来源行。关联行还要求同类主行可见。重启用相同 run 和缓存目录重复执行，增补新候选要新建 run。预览每次从头看，不代表断点进度。
- 单 schema 互斥。每次最多 20 条，可用 `--limit` 指定 1–500。每次尝试前等待 1000 毫秒，`--interval` 可设为 350–60000 毫秒。此限速仅针对本地缓存处理。尚未实现联网采集。
- 每条单独事务，先读取缓存再锁行复核，修改、前值、后值和进度一并提交到副本。只补缺失字段和缺失标签。来源标识、类别、季度等冲突跳过，不创建来源或变更关联。角色与排期需单独的可靠来源，本脚本不补。
- 缓存损坏或入队后不可读时，分别等待 5、10、20 秒后允许重试。第四次失败进入 failed。命令只执行一批，检查 checkpoint 中的 pending、retry 和 retry_at，再用相同命令继续。退出码 2 提示有失败或冲突，其他异常检查后可续跑。
- 回滚会取消该 run 未处理和待重试项，按批恢复 changed，直至 changed 清零。整行与写后快照不一致或已删除时标记 conflict，保留现场。人工核对副本内 work_backfill 的 before_patch 和 after_row 后处理。不要提交缓存、明细或数据库副本。

## 本轮验证

首次限制 2 条并截断一份缓存副本，1 条成功、1 条退避。续跑处理剩余 6 条，提前重跑处理 0 条。恢复缓存后仅重试 1 条，再跑 0 条。7 行全部回滚，按 ID 对比原副本全部字段差异 0，前后统计文件一致。本机汇总在忽略目录 `output/kuping-backfill/` 下的 before.json、after.json、rollback.json 和 restored.json，未入库。

独立测试在本机测试库中新建随机 schema，依赖已就绪的 community_work 表结构，结束时清理测试创建的 schema。运行 `MISSKEY_CONFIG_YML=test.yml node --test scripts/backfill_work_details.test.mjs`，覆盖预览、限速、分批、隐藏、锁定、来源错配、持久退避和重试上限、人工改动冲突与回滚幂等。

## 隔离副本只读审计

2026-12-19 使用本机已有的 `kuping_copy_dec18` schema 运行：

```sh
MISSKEY_CONFIG_YML=test.yml node scripts/audit_work_details.mjs kuping_copy_dec18
```

该副本共有 19 个可见主条目和 1 个可见关联条目，仍属于演练样本，不是完整历史库。动画 2 个主条目、1 个关联条目；其中 2 个主行的 `mediaInfo` 仍为空，按现有详情合并规则也没有可补来源，2 个主行均没有角色资料。动画主行中 1 个已有有效补充字段。电视剧 2 个主条目的 `mediaInfo` 均为空，电影 3 个主条目均为空。图书 1 个主条目的 `mediaInfo` 为空且该字段被锁定，审计将其单独计入 `lockedBlank`。

审计同时输出原始缺失和按详情合并后的有效缺失，角色字段只统计是否存在，不代表完整演职人员覆盖率。该副本没有完整来源缓存和完整后台状态，不能据此推算线上缺失率，也没有启动任何外部请求或写入。
