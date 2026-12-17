/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { MoreThanOrEqual } from 'typeorm';
import type { DataSource } from 'typeorm';
import type { IdService } from '@/core/IdService.js';
import { MiCommunityReview } from '@/models/CommunityPulse.js';
import { dayMs, excludedAccounts, monday, shanghaiDay, weekMs } from './community-pulse.js';

type Fact = { user: string; id: string };
type Pulse = { user: string; day: string; read: boolean; impressions: number; overlaps: number; reports: number; hides: number; batches: number; authors: number };
const threshold = 5;
const local = 'u.host IS NULL AND NOT u."isBot" AND NOT u."isDeleted" AND u.id <> ALL($1::varchar[])';
const original = (alias: string) => `${alias}.visibility = 'public' AND ${alias}."replyId" IS NULL AND ${alias}."renoteId" IS NULL AND ${alias}."channelId" IS NULL`;

// Fixed windows, no caller-controlled filters or per-account drill-down.
export async function communityPeriods(db: DataSource, ids: IdService, now: number) {
	const thisWeek = monday(now);
	const since = thisWeek - 8 * weekMs;
	const excluded = excludedAccounts();
	const params = [excluded, ids.gen(since)];
	const date = (id: string) => ids.parse(id).date.getTime();
	const [people, actions, first, pulses, reports, entries, reviews] = await Promise.all([
		db.query<{ id: string }[]>(`SELECT id FROM "user" u WHERE ${local} AND id >= $2`, params),
		db.query<(Fact & { kind: string })[]>(`
			WITH cohort AS (SELECT id FROM "user" u WHERE ${local} AND id >= $2)
			SELECT c.id AS "user", f.id, 'join' AS kind FROM cohort c JOIN following f ON f."followerId" = c.id
			UNION ALL SELECT c.id, r.id, 'join' FROM cohort c JOIN registry_item r ON r."userId" = c.id
				WHERE r.domain IS NULL AND r.scope = ARRAY['client','community','topics']::varchar[] AND jsonb_typeof(r.value) = 'string'
			UNION ALL SELECT c.id, r.id, 'act' FROM cohort c JOIN note_reaction r ON r."userId" = c.id
				JOIN note n ON n.id = r."noteId" AND n."userId" <> c.id AND n.visibility = 'public'
			UNION ALL SELECT c.id, n.id, CASE WHEN n."replyId" IS NOT NULL AND n."replyUserId" <> c.id
				AND jsonb_array_length(p."replyVisibleContents") = 0 THEN 'reply' ELSE 'post' END
				FROM cohort c JOIN note n ON n."userId" = c.id LEFT JOIN note p ON p.id = n."replyId"
				WHERE n.visibility = 'public' AND n."renoteId" IS NULL`, params),
		// Only return IDs. Compare normalized text in SQL, never copy it to telemetry.
		db.query<(Fact & { response: string | null })[]>(`
			WITH roots AS (
				SELECT n.id, n."userId" FROM note n JOIN "user" u ON u.id = n."userId"
				WHERE ${local} AND n.id >= $2 AND ${original('n')}
					AND NOT EXISTS (SELECT 1 FROM note prev WHERE prev."userId" = n."userId" AND prev.id < n.id AND ${original('prev')})
			), replies AS (
				SELECT r.id, r."replyId", r."userId", lower(regexp_replace(coalesce(r.text,''), '[[:space:][:punct:]]+', '', 'g')) AS body
				FROM note r JOIN "user" u ON u.id = r."userId"
				WHERE ${local} AND r.id >= $2 AND r.visibility = 'public' AND r."replyId" IS NOT NULL AND r."renoteId" IS NULL
			), candidates AS (
				SELECT *, row_number() OVER (PARTITION BY "userId", body ORDER BY id) AS seq FROM replies
				WHERE length(body) >= 3 AND body !~ '^(解锁|看看|支持|路过|求资源|打卡|签到|回复可见|评论可见|[0-9]+|(.)(\\2)+)$'
			)
			SELECT n.id, n."userId" AS "user", min(r.id) AS response FROM roots n
			LEFT JOIN candidates r ON r."replyId" = n.id AND r."userId" <> n."userId" AND r.seq = 1
			GROUP BY n.id, n."userId"`, params),
		db.query<Pulse[]>(`SELECT u.id AS "user", day::text, read, impressions, "overlaps", hides, reports, batches, authors
			FROM community_pulse p JOIN "user" u ON u.id = p."userId" WHERE ${local} AND day >= $2`, [excluded, shanghaiDay(since - dayMs)]),
		db.query<(Fact & { resolved: boolean; reviewed: boolean; changed: boolean; helpful: boolean | null })[]>(`
			SELECT r.id, u.id AS "user", resolved, "reviewedAt" IS NOT NULL AS reviewed,
				"reviewedAt" IS NOT NULL AND "initialResolvedAs" IS DISTINCT FROM "resolvedAs" AS changed, helpful
			FROM abuse_user_report r JOIN "user" u ON u.id = r."reporterId" WHERE ${local} AND r.id >= $2`, params),
		db.query<{ user: string; at: string; status: string }[]>(`
			SELECT u.id AS "user", h->>'at' AS at, h->>'status' AS status
			FROM event_entry e JOIN note n ON n.id = e."noteId" JOIN "user" u ON u.id = n."userId"
			CROSS JOIN LATERAL jsonb_array_elements(e.history) h
			WHERE ${local} AND h->>'at' >= $2`, [excluded, new Date(since).toISOString()]),
		db.manager.findBy(MiCommunityReview, { week: MoreThanOrEqual(shanghaiDay(since)) }),
	]);
	const opened = new Set(pulses.map(p => p.user + ':' + p.day));
	const reads = new Set(pulses.filter(p => p.read).map(p => p.user + ':' + p.day));
	const days = new Set(pulses.map(p => p.day));
	const joined = new Set<string>();
	const acted = new Set<string>();
	const posted = new Set<string>();
	for (const row of actions) {
		const time = date(row.id);
		const created = date(row.user);
		if (time >= created && time < created + dayMs) {
			if (row.kind === 'join') joined.add(row.user);
			if (row.kind === 'act' || row.kind === 'reply') acted.add(row.user);
		}
		if (row.kind === 'reply' || row.kind === 'post') posted.add(row.user + ':' + shanghaiDay(time));
	}

	function period(from: number, weeks: number) {
		const until = Math.min(now, from + weeks * weekMs);
		const start = shanghaiDay(from);
		const end = shanghaiDay(until - 1);
		const includes = (time: number) => time >= from && time < until;
		const count = (n: number) => n >= threshold ? n : null;
		const cohort = people.filter(p => includes(date(p.id)));
		const mature = cohort.filter(p => date(p.id) + dayMs <= now);
		const eligible = cohort.map(p => ({ id: p.id, day: shanghaiDay(date(p.id) + dayMs) })).filter(p => p.day < shanghaiDay(now));
		const visits = (set: Set<string>) => eligible.length >= threshold && eligible.every(p => days.has(p.day))
			? eligible.filter(p => set.has(p.id + ':' + p.day)).length : null;
		const roots = first.filter(n => includes(date(n.id)) && date(n.id) + dayMs <= now);
		const exposures = pulses.filter(p => p.day >= start && p.day <= end && p.impressions > 0);
		const enough = (rows: { user: string }[]) => new Set(rows.map(p => p.user)).size >= threshold;
		const visible = enough(exposures);
		const sum = (key: 'impressions' | 'overlaps' | 'hides' | 'reports' | 'batches' | 'authors') =>
			visible ? exposures.reduce((total, p) => total + p[key], 0) : null;
		const cases = reports.filter(r => includes(date(r.id)));
		const ratings = cases.filter(r => r.helpful != null);
		const album = entries.filter(e => includes(Date.parse(e.at)));
		const authors = (status: string) => enough(album) ? new Set(album.filter(e => e.status === status).map(e => e.user)).size : null;
		const logs = reviews.filter(r => r.week >= start && r.week <= end);
		const review = weeks === 1 ? logs[0] : undefined;
		return {
			start, end, version: '1', covered: weeks === 1 ? false : Array.from({ length: weeks * 7 }, (_, i) => days.has(shanghaiDay(from + i * dayMs))).every(Boolean),
			signups: count(cohort.length), mature: count(mature.length),
			activated: mature.length >= threshold ? mature.filter(p => joined.has(p.id) && acted.has(p.id)).length : null,
			eligible: count(eligible.length), opened: visits(opened), read: visits(reads), posted: visits(posted),
			first: count(roots.length),
			answered: roots.length >= threshold ? roots.filter(n => n.response && date(n.response) < date(n.id) + dayMs).length : null,
			impressions: sum('impressions'), overlaps: sum('overlaps'), reports: sum('reports'), hides: sum('hides'),
			batches: sum('batches'), authors: sum('authors'),
			entries: authors('pending'), shown: authors('shown'), withdrawn: authors('withdrawn'), disputes: authors('disputed'),
			filed: enough(cases) ? cases.length : null, resolved: enough(cases) ? cases.filter(r => r.resolved).length : null,
			reviewed: enough(cases) ? cases.filter(r => r.reviewed).length : null, changed: enough(cases) ? cases.filter(r => r.changed).length : null,
			rated: enough(ratings) ? ratings.length : null, helpful: enough(ratings) ? ratings.filter(r => r.helpful).length : null,
			minutes: logs.length === weeks ? logs.reduce((total, log) => total + log.minutes, 0) : null,
			sampled: review?.sampled ?? null, valid: review?.valid ?? null, memo: review?.memo ?? '', decision: review?.decision ?? '', revision: review?.revision ?? 0,
		};
	}

	return [period(since, 4), period(since + 4 * weekMs, 4), ...Array.from({ length: 9 }, (_, i) => period(thisWeek - i * weekMs, 1))];
}
