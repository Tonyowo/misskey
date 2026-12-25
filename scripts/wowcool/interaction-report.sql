-- SPDX-License-Identifier: AGPL-3.0-only
-- Run with psql -X -v ON_ERROR_STOP=1 -f interaction-report.sql on the WowCool AID database.
-- Only aggregate results leave the database. No registration, private content or analytics events required.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';
WITH RECURSIVE bounds AS (
 SELECT floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint - 946684800000 AS cutoff
), digits AS (
 SELECT cutoff, cutoff - days::bigint * 86400000 AS value, days, ''::text AS suffix
 FROM bounds CROSS JOIN (VALUES (0),(1),(7),(30)) w(days)
 UNION ALL
 SELECT cutoff, value / 36, days, substr('0123456789abcdefghijklmnopqrstuvwxyz', (value % 36)::int + 1, 1) || suffix
 FROM digits WHERE length(suffix) < 8
), limits AS (
 SELECT days, suffix AS start_id FROM digits WHERE length(suffix) = 8
), roots AS MATERIALIZED (
 SELECT n.id, n."userId", n.tags,
   CASE WHEN u.verification->>'kind' = 'official' THEN 'official' ELSE 'member' END AS desk,
   NOT EXISTS (SELECT 1 FROM note p WHERE p."userId" = n."userId" AND p.id < n.id
    AND p.visibility='public' AND p."replyId" IS NULL AND p."renoteId" IS NULL AND p."channelId" IS NULL) AS debut
 FROM note n JOIN "user" u ON u.id=n."userId"
 WHERE n.id >= (SELECT start_id FROM limits WHERE days=30) AND n.id < (SELECT start_id FROM limits WHERE days=0)
 AND n."userHost" IS NULL AND n.visibility='public' AND n."replyId" IS NULL AND n."renoteId" IS NULL AND n."channelId" IS NULL
 AND NOT u."isBot" AND NOT u."isSuspended" AND NOT u."isDeleted"
), responses AS (
 SELECT n.id, min(r.id) AS first_reply
 FROM roots n JOIN note r ON r."replyId"=n.id AND r."userId"<>n."userId"
 JOIN "user" u ON u.id=r."userId"
 WHERE r.visibility='public' AND r."channelId" IS NULL AND r."renoteId" IS NULL
 AND r.id < (SELECT start_id FROM limits WHERE days=0)
 AND NOT u."isBot" AND NOT u."isSuspended" AND NOT u."isDeleted"
 GROUP BY n.id
), conversations AS (
 SELECT n.id AS root, n.id, n."userId" AS author, 0 AS depth FROM roots n
 UNION ALL
 SELECT c.root, r.id, r."userId", c.depth + 1
 FROM conversations c JOIN note r ON r."replyId"=c.id
 JOIN "user" u ON u.id=r."userId"
 WHERE r.visibility='public' AND r."channelId" IS NULL AND r."renoteId" IS NULL
 AND r.id > c.id AND r.id < (SELECT start_id FROM limits WHERE days=0)
 AND NOT u."isBot" AND NOT u."isSuspended" AND NOT u."isDeleted"
), engagement AS (
 SELECT c.root, count(*) FILTER (WHERE depth>1) AS nested,
   count(DISTINCT c.author) AS participants,
   bool_or(depth>1 AND c.author=n."userId" AND c.author<>parent."userId") AS returned
 FROM conversations c JOIN roots n ON n.id=c.root JOIN note r ON r.id=c.id
 LEFT JOIN note parent ON parent.id=r."replyId" GROUP BY c.root
), facts AS (
 SELECT n.*, r.first_reply, e.nested, e.participants, e.returned,
   (SELECT sum((strpos('0123456789abcdefghijklmnopqrstuvwxyz',substr(r.first_reply,i,1)) -
                strpos('0123456789abcdefghijklmnopqrstuvwxyz',substr(n.id,i,1))) * power(36::numeric,8-i))
    FROM generate_series(1,8) i) AS delay_ms
 FROM roots n JOIN engagement e ON e.root=n.id LEFT JOIN responses r ON r.id=n.id
)
SELECT days, desk, count(*) AS posts, count(DISTINCT "userId") AS authors,
 sum(nested) AS nested, count(*) FILTER (WHERE participants>=3) AS three_way,
 count(*) FILTER (WHERE returned) AS author_responded,
 count(first_reply) AS replied, count(*) FILTER (WHERE cardinality(tags)>0) AS tagged,
 count(*) FILTER (WHERE mature) AS mature_posts,
 count(*) FILTER (WHERE mature AND delay_ms BETWEEN 0 AND 86399999) AS replied_24h,
 count(*) FILTER (WHERE mature AND debut) AS mature_debuts,
 count(*) FILTER (WHERE mature AND debut AND delay_ms BETWEEN 0 AND 86399999) AS debut_replied_24h
FROM (SELECT f.*, l.days, f.id < (SELECT start_id FROM limits WHERE days=1) AS mature
 FROM facts f JOIN limits l ON l.days IN (7,30) AND f.id >= l.start_id) cohorts
GROUP BY days,desk ORDER BY days,desk;
ROLLBACK;
