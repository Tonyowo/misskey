# WowCool 本站个人主页三项统计维护手册

仅在批准的维护窗口执行写操作。本文假定 PostgreSQL 使用 public schema。先在隔离恢复库演练。旧应用和新关注触发器同时运行会重复计数，新应用缺少迁移会漏计，禁止滚动升级。

## 口径与在线只读检查

- 只核对 host IS NULL 的全部用户，包括零记录用户。notesCount 为 note 中该作者的所有现存记录，包含所有可见性、回复、转发、引用和频道帖子。主页列表可能经过过滤。发帖和删帖保留应用事务计数。
- followingCount 和 followersCount 分别为 following 中有效出边与入边。沿用 UserFollowingService 对迁移的判断，任一端 movedToUri 非空的关系不贡献计数。已迁移账号两项归零，恢复时重算。待批准请求不算，软删除仍存的关系按相同规则统计，物理删除级联移除。远端参与本站关系，但不重算远端账号字段。
- 在已构建的新版本 packages/backend 下执行 `node scripts/recount_user_notes.mjs`。默认只读一致性快照，checked 为扫描数，mismatched 为去重差异人数，differences 按字段计数，samples 最多五人，legacyTriggers 提示旧触发器，repaired 为实际修正人数。早期启动时的一次性帖子修复标记无法替代此次操作，不必删除 Redis 标记。

## 1 备份

确认已批准的 custom 发布版本可用。维护页挡住外部流量，停所有实例、队列 worker、定时写入及自动重启，等在途事务结束。保持 PostgreSQL 运行。以下 Bash 命令需在同一会话中执行，PGSERVICE 指向已配置的生产连接，必须与 Misskey 配置的主库一致。不要把密码写入命令或日志。

```bash
set -euo pipefail
umask 077
cd /home/ubuntu/misskey
export MISSKEY_CONFIG_YML="$PWD/.config/default.yml"
export PGSERVICE="${PGSERVICE:?先指定已核实的服务名}"
sql=(psql -X -v ON_ERROR_STOP=1)
"${sql[@]}" -c 'SELECT current_database(), current_user, inet_server_addr(), inet_server_port(), pg_is_in_recovery()'
git status --short
```

核对主库、干净工作树、磁盘空间及服务已停止，异常立即中止。保留旧构建和配置。对象存储文件本次不改。

```bash
B=$(mktemp -d "$HOME/profile-counts.XXXXXXXX")
echo "$B"
git rev-parse HEAD > "$B/revision"
tar -czf "$B/config.tar.gz" .config
pg_dump -Fc -f "$B/db.dump"
pg_restore --list "$B/db.dump" > "$B/catalog"
"${sql[@]}" -c 'COPY (SELECT id,"notesCount","followingCount","followersCount" FROM "user" WHERE host IS NULL) TO STDOUT CSV HEADER' > "$B/counts.csv"
"${sql[@]}" -Atc "SELECT pg_get_triggerdef(oid)||';' FROM pg_trigger WHERE tgrelid='public.note'::regclass AND tgname='notes_insert_delete'" > "$B/legacy.sql"
(cd "$B" && sha256sum revision config.tar.gz db.dump catalog counts.csv legacy.sql > SHA256SUMS && sha256sum -c SHA256SUMS)
cat "$B/legacy.sql"
```

备份包含敏感信息，限制访问并在独立空库试恢复。核实旧触发器为 AFTER INSERT OR DELETE FOR EACH ROW，函数为 public.sync_user_notes_count()，如有其他业务逻辑须停止并单独审查。

## 2 修复计数路径

切至已审核的发布提交，确认无额外迁移。不要使用会自动启动服务的升级脚本。

```bash
git switch --detach "${RELEASE_SHA:?指定已审核且已取回的完整提交}"
pnpm install --frozen-lockfile
pnpm run build
cd packages/backend
pnpm typeorm migration:show -d ormconfig.js
```

仅允许 LocalFollowingCounts1797276047872 待执行。先移除已核实的旧帖子触发器，保留函数。脚本可重复运行，定义不匹配会报错。关注迁移只安装关系增删和账号迁移、删除触发器，不补历史数据。

```bash
"${sql[@]}" -f scripts/remove_legacy_notes_trigger.sql
pnpm run migrate
pnpm typeorm migration:show -d ormconfig.js
node scripts/recount_user_notes.mjs
```

## 3 全量校正

确认无待执行迁移、legacyTriggers 为空、样例符合预期。保持停写。apply 在一个事务内锁住 note、following 和 user 的写入，按 ID 每批读取 500 人，只更新有差异的字段。锁超时 5 秒，单条语句超时 5 分钟，失败回滚后查明原因再试。不要在有写流量时依赖锁强行操作。

```bash
node scripts/recount_user_notes.mjs --apply --maintenance
node scripts/recount_user_notes.mjs
```

## 4 复查

第二次输出三项 differences、mismatched、repaired 必须全为零。执行下列查询，前三项应分别等于后三项。

```bash
"${sql[@]}" <<'SQL'
SELECT username,"notesCount","followingCount","followersCount",(select count(*) from note where "userId"=u.id) notes,(select count(*) from following f join "user" v on v.id=f."followeeId" where f."followerId"=u.id and v."movedToUri" is null and u."movedToUri" is null) outgoing,(select count(*) from following f join "user" v on v.id=f."followerId" where f."followeeId"=u.id and v."movedToUri" is null and u."movedToUri" is null) incoming FROM "user" u where host is null and username in ('game','movie','anime');
SQL
```

在维护页后启动新版，确保全部进程均已切换。用以下命令和浏览器强制刷新 /@game、/@movie、/@anime，对照当时 SQL 与主页三项。若已有新活动，重新查询同一时段数据。不要清空 Redis 或登录信息。通过后恢复流量及后台任务，再做只读核查。

```bash
for name in game movie anime; do
  curl -fsS -H 'Content-Type: application/json' -d "{\"username\":\"$name\"}" https://wowcool.moe/api/users/show |
    jq '[.username,.notesCount,.followingCount,.followersCount]'
done
```

若公网被维护页拦截，通过已配置的内部入口核验。

## 回滚

保持停写，若已启动新版先全部停止。核验校验和。只有确认此次迁移已成功且是最后一项时，才在新版 packages/backend 执行 `pnpm run revert` 一次，确认两个 mk_local_follow_* 触发器已撤销。未执行迁移则跳过。不要把旧应用与新触发器混用。

通常保留校正值和已移除旧帖子触发器的状态。仅在确需还原旧数值且自备份以来没有业务写入时运行以下命令。

```bash
(cd "$B" && sha256sum -c SHA256SUMS && "${sql[@]}" <<'SQL'
BEGIN;
LOCK TABLE "user" IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE prior AS SELECT id,"notesCount","followingCount","followersCount" FROM "user" WITH NO DATA;
\copy prior FROM 'counts.csv' CSV HEADER
UPDATE "user" u SET "notesCount"=p."notesCount","followingCount"=p."followingCount","followersCount"=p."followersCount"
FROM prior p WHERE u.id=p.id AND u.host IS NULL;
COMMIT;
SQL
)
```

仅为严格还原原始环境且明确接受重复计数风险时，确认旧触发器不存在、函数仍在并审核 DDL 后用 psql -X -v ON_ERROR_STOP=1 -f "$B/legacy.sql" 恢复。回到仓库根目录，按 revision 切回旧提交，使用旧构建或重新安装依赖构建，再启动并核验。若已经恢复写入，禁止覆盖新数据，先重新备份并在独立库恢复分析，按最新关系和帖子重新对账。
