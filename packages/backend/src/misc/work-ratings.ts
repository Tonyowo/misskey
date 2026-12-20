/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { catalogueCategory } from '@/misc/work-catalogue.js';
import { In } from 'typeorm';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { communityWorkSchema } from '@/models/json-schema/community-work.js';
import type { EntityManager } from 'typeorm';

export const workIdParam = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' } as const;
export const missingWork = {
	message: 'Work unavailable.',
	code: 'NO_SUCH_WORK',
	id: 'd6cbd49f-15e1-4c32-bec7-10107e7ff381',
} as const;

export async function workGroup(manager: EntityManager, id: string) {
	const repo = manager.getRepository(MiCommunityWork);
	const row = await repo.findOne({
		where: { id, visible: true },
		select: { id: true, matchId: true, matchState: true },
	});
	if (!row || row.matchState === 'pending') return null;
	const primary = row.matchState === 'linked' ? row.matchId : row.id;
	if (!primary || !await repo.existsBy({ id: primary, visible: true, matchState: In(['single', 'separate']) })) return null;
	const linked = await repo.find({ where: { matchId: primary, matchState: 'linked', visible: true }, select: { id: true } });
	return [primary, ...linked.map(item => item.id)];
}

// $2 is the viewer ID and $3 the instance visitor policy. Apply before pagination.
export const reviewAccess = `AND ($2::varchar IS NOT NULL OR (NOT r."requireSigninToViewContents" AND $3 <> 'none' AND ($3 <> 'local' OR r.host IS NULL)))
	AND NOT EXISTS (SELECT 1 FROM muting WHERE "muterId" = $2 AND "muteeId" = r."userId")
	AND NOT EXISTS (SELECT 1 FROM blocking WHERE ("blockerId" = $2 AND "blockeeId" = r."userId")
		OR ("blockeeId" = $2 AND "blockerId" = r."userId"))`;

export const scoredWorkSchema = {
	...communityWorkSchema,
	properties: {
		...communityWorkSchema.properties,
		average: { type: 'number', optional: false, nullable: false },
		count: { type: 'number', optional: false, nullable: false },
	},
} as const;

// Decisions apply to one score event. Editing text, changing status or linking
// catalogs must never revive an older vote or carry a penalty onto a new one.
export const scoreDecisions = `decisions AS (
	SELECT DISTINCT ON ("eventId") * FROM work_score_decision ORDER BY "eventId", id DESC
)`;

const currentVotes = `WITH ${scoreDecisions}, excluded AS (
	SELECT e."userId", e."workId" FROM decisions d JOIN work_score_event e ON e.id = d."eventId"
	WHERE d.excluded AND e.id = (
		SELECT h.id FROM work_score_event h WHERE h."userId" = e."userId" AND h."workId" = e."workId"
		ORDER BY h."createdAt" DESC, h.id DESC LIMIT 1
	)
), latest AS (`;

const publicRating = `r."userId", r."workId", r."reviewId", r."reviewedAt", r.review, r.spoiler, r.showcase,
	CASE WHEN EXISTS (SELECT 1 FROM excluded x WHERE x."userId" = r."userId" AND x."workId" = r."workId")
		THEN 0 ELSE r.score END AS score`;

// Resolve aliases first, then take the member's latest record across all visible sources.
export function latestVotes(scope: 'category' | 'page' | 'member') {
	const filter = scope === 'member' ? 'r."userId" = $1' : scope === 'category' ? `($1::varchar IS NULL OR ${catalogueCategory('w')} = $1)` : 'w.id = ANY($1::uuid[])';
	return `${currentVotes}${resolvedVotes(filter, scope !== 'page')})`;
}

// Filter by canonical work or member before sorting, never by score or review.
function resolvedVotes(filter: string, catalogueOnly = true) {
	return `SELECT DISTINCT ON (w.id, r."userId") w.id AS primary_id, ${publicRating}, u."requireSigninToViewContents", u.host
	FROM work_rating r
	JOIN "user" u ON u.id = r."userId" AND NOT u."isDeleted" AND NOT u."isSuspended" AND NOT u."isBot"
	JOIN community_work s ON s.id = r."workId" AND s.visible AND s."matchState" <> 'pending'
	JOIN community_work w ON w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
		AND w.visible ${catalogueOnly ? `AND ${catalogueCategory('w')} IS NOT NULL` : ''} AND w."matchState" IN ('single', 'separate')
	WHERE ${filter}
	ORDER BY w.id, r."userId", r."updatedAt" DESC, r."workId"`;
}

export const candidateVotes = resolvedVotes('w.id IN (SELECT id FROM pool)');
export const peerVotes = resolvedVotes('w.id IN (SELECT primary_id FROM mine WHERE favorite)');
export const pickedVotes = resolvedVotes('r."userId" IN (SELECT "userId" FROM matches)');

export async function scoreWorks(manager: EntityManager, works: MiCommunityWork[]) {
	if (!works.length) return [];
	const rows = await manager.query<{ id: string; count: number; average: number }[]>(latestVotes('page') + `
		SELECT primary_id AS id, COUNT(*)::int AS count, ROUND(AVG(score), 1)::float8 AS average
		FROM latest WHERE score > 0 GROUP BY primary_id`, [works.map(work => work.id)]);
	const scores = new Map(rows.map(row => [row.id, row]));
	return works.map(work => ({ ...work, average: scores.get(work.id)?.average ?? 0, count: scores.get(work.id)?.count ?? 0 }));
}

export const hotWorks = `SELECT primary_id, COUNT(*)::int AS participants FROM latest r
	WHERE "reviewedAt" >= CURRENT_TIMESTAMP - INTERVAL '7 days'
	AND (score > 0 OR (review <> '' ${reviewAccess}))
	GROUP BY primary_id ORDER BY COUNT(*) DESC, MAX("reviewedAt") DESC, primary_id`;

// A later source merge must not count two scores from the same member.
export const latest = `${currentVotes}
	SELECT DISTINCT ON (r."userId") ${publicRating}, u."requireSigninToViewContents", u.host FROM work_rating r
	JOIN "user" u ON u.id = r."userId" AND NOT u."isDeleted" AND NOT u."isSuspended" AND NOT u."isBot"
	WHERE r."workId" = ANY($1::uuid[])
	ORDER BY r."userId", r."updatedAt" DESC, r."workId"
)`;

export const interactions = `SELECT r.* FROM (
	SELECT i.*, u."requireSigninToViewContents", u.host FROM work_interaction i
	JOIN "user" u ON u.id = i."userId" AND NOT u."isDeleted" AND NOT u."isSuspended" AND NOT u."isBot"
	WHERE i.active
) r WHERE true ${reviewAccess}`;

export async function visibleReview(manager: EntityManager, workId: string, reviewId: string, viewer: string | null, policy: string) {
	const ids = await workGroup(manager, workId);
	if (!ids) return null;
	const [row] = await manager.query<{ userId: string; workId: string; spoiler: boolean }[]>(latest + `
		SELECT r."userId", r."workId", r.spoiler FROM latest r
		WHERE r."reviewId" = $4 AND review <> '' ${reviewAccess}`, [ids, viewer, policy, reviewId]);
	return row ?? null;
}
