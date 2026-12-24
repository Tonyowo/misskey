/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { catalogueCategory } from '@/misc/work-catalogue.js';
import type { EntityManager } from 'typeorm';
import { scoreDecisions } from '@/misc/work-ratings.js';

export const minimum = 3;
export const prior = 5;

// Period boards use only changes made within the calendar window. A zero
// cancels the earlier vote; filtering it before DISTINCT would revive that vote.
// Settle each source first so retiring a duplicate does not cancel the retained score.
export const periodVotes = `WITH ${scoreDecisions}, sources AS (
	SELECT DISTINCT ON (s.id, e."userId") w.id AS primary_id, s.id AS source_id, e."userId", e."createdAt", e.score, e.retired, e.id AS event_id
	FROM work_score_event e
	JOIN "user" u ON u.id = e."userId" AND NOT u."isDeleted" AND NOT u."isSuspended" AND NOT u."isBot"
	JOIN community_work s ON s.id = e."workId" AND s.visible AND s."matchState" <> 'pending'
	JOIN community_work w ON w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
		AND w.visible AND ${catalogueCategory('w')} IS NOT NULL AND w."matchState" IN ('single', 'separate')
	WHERE ($1::varchar IS NULL OR ${catalogueCategory('w')} = $1)
		AND NOT e.baseline AND e."createdAt" >= $2 AND e."createdAt" < $3
	ORDER BY s.id, e."userId", e."createdAt" DESC, e.id
), latest AS (
	SELECT DISTINCT ON (primary_id, "userId") primary_id, CASE WHEN d.excluded THEN 0 ELSE score END AS score
	FROM sources LEFT JOIN decisions d ON d."eventId" = event_id WHERE NOT retired
	ORDER BY primary_id, "userId", sources."createdAt" DESC, source_id
)`;

const beijing = 8 * 3600000;

export function awardWindow(now: number, year = new Date(now + beijing).getUTCFullYear()) {
	const start = Date.UTC(year, 0, 1) - beijing;
	const vote = Date.UTC(year, 11, 11) - beijing;
	const end = Date.UTC(year, 11, 25) - beijing;
	const reveal = Date.UTC(year, 11, 31) - beijing;
	const phase = now < vote ? 'nomination' : now < end ? 'vote' : now < reveal ? 'count' : 'result';
	return { year, phase, cancelled: year === 2026, start: new Date(start), end: new Date(end) } as const;
}

// Every work reaching the threshold qualifies. A late entry cannot displace an earlier one.
export async function nominees(manager: EntityManager, window: ReturnType<typeof awardWindow>, category: string | null = null) {
	return manager.query<{ id: string; category: string; average: number; count: number }[]>(periodVotes + `
		, pool AS (
			SELECT primary_id AS id, ${catalogueCategory('w')} AS category,
				COUNT(*)::int AS count, SUM(score) AS total
			FROM latest JOIN community_work w ON w.id = primary_id
			WHERE score > 0 GROUP BY primary_id, w.id
		)
		SELECT id, category, count, ROUND(total::numeric / count, 1)::float8 AS average
		FROM pool WHERE count >= ${minimum}
		ORDER BY category, count DESC, total DESC, id`, [category, window.start, window.end]);
}

// Older ballots used the shared screen category. Prefer an explicit ballot
// when both formats exist, without changing records during a read.
export const awardBallots = `WITH mapped AS (
	SELECT v.*, CASE WHEN v.category = 'screen' AND w.category IN ('film', 'tv')
		THEN w.category ELSE v.category END AS kind
	FROM work_award_vote v JOIN community_work w ON w.id = v."workId"
	WHERE v.year = $1 AND ($2::varchar IS NULL OR v."userId" = $2)
), ballots AS (
	SELECT DISTINCT ON ("userId", kind) "userId", "workId", kind AS category
	FROM mapped ORDER BY "userId", kind, (category = kind) DESC
)`;
