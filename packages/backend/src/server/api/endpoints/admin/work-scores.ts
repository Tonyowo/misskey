/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { scoreDecisions } from '@/misc/work-ratings.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const number = { type: 'number', optional: false, nullable: false } as const;
const flag = { type: 'boolean', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'read:admin:meta',
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				eventId: text, workId: text, title: text, username: text, score: number, createdAt: text,
				baseline: flag, current: flag, voters: number, works: number, decision: number, excluded: flag,
				history: {
					type: 'array', optional: false, nullable: false,
					items: {
						type: 'object', optional: false, nullable: false,
						properties: { admin: text, reason: text, excluded: flag, createdAt: text },
					},
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		state: { type: 'string', enum: ['pending', 'all', 'excluded', 'accepted'], default: 'pending' },
		query: { type: 'string', maxLength: 120, pattern: '^[^\\u0000]*$' },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
	},
	required: [],
} as const;

type Row = {
	eventId: string; workId: string; title: string; username: string; score: number; createdAt: Date;
	baseline: boolean; current: boolean; voters: number; works: number; decision: number; excluded: boolean;
	history: { admin: string; reason: string; excluded: boolean; createdAt: string }[];
};

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async ps => {
			// Compute signals before filtering or pagination. Repeated edits by one
			// account and linked sources cannot inflate either distinct count.
			const rows = await db.query<Row[]>(`WITH ${scoreDecisions}, recent AS (
				SELECT e.id, e."userId", e.score, floor(extract(epoch FROM e."createdAt") / 600) AS bucket,
					CASE WHEN w."matchState" = 'linked' THEN w."matchId" ELSE w.id END AS target
				FROM work_score_event e JOIN community_work w ON w.id = e."workId"
				JOIN "user" u ON u.id = e."userId" AND NOT u."isDeleted" AND NOT u."isSuspended" AND NOT u."isBot"
				WHERE e."createdAt" >= CURRENT_TIMESTAMP - INTERVAL '7 days' AND NOT e.baseline AND e.score > 0
			), bursts AS (
				SELECT target, bucket, score, COUNT(DISTINCT "userId")::int AS voters FROM recent
				WHERE score IN (1, 10) GROUP BY target, bucket, score HAVING COUNT(DISTINCT "userId") >= 5
			), batches AS (
				SELECT "userId", bucket, COUNT(DISTINCT target)::int AS works FROM recent
				GROUP BY "userId", bucket HAVING COUNT(DISTINCT target) >= 10
			), page AS (
				SELECT e.id AS "eventId", e."workId", e."userId", w.title, u.username,
					CASE WHEN w."matchState" = 'linked' THEN w."matchId" ELSE w.id END AS target, e.score, e."createdAt", e.baseline,
					COALESCE(b.voters, 0) AS voters, COALESCE(a.works, 0) AS works,
					COALESCE(d.id, 0) AS decision, COALESCE(d.excluded, false) AS excluded
				FROM work_score_event e JOIN "user" u ON u.id = e."userId" JOIN community_work w ON w.id = e."workId"
				LEFT JOIN recent r ON r.id = e.id
				LEFT JOIN bursts b ON b.target = r.target AND b.bucket = r.bucket AND b.score = r.score
				LEFT JOIN batches a ON a."userId" = r."userId" AND a.bucket = r.bucket
				LEFT JOIN decisions d ON d."eventId" = e.id
				WHERE e.score > 0 AND (w.title ILIKE $2 OR u.username ILIKE $2)
				AND CASE $1 WHEN 'pending' THEN d.id IS NULL AND (b.voters IS NOT NULL OR a.works IS NOT NULL)
					WHEN 'excluded' THEN d.excluded WHEN 'accepted' THEN NOT d.excluded ELSE true END
				ORDER BY e."createdAt" DESC, e.id DESC LIMIT 21 OFFSET $3
			)
			SELECT p."eventId", p."workId", p.title, p.username, p.score, p."createdAt", p.baseline,
				p.voters, p.works, p.decision, p.excluded,
				COALESCE(p."eventId" = (SELECT h.id FROM work_score_event h
					WHERE h."userId" = p."userId" AND h."workId" = (
						SELECT v."workId" FROM work_rating v JOIN community_work s ON v."workId" = s.id
						JOIN community_work t ON t.id = p.target AND t.visible AND t."matchState" IN ('single', 'separate')
						WHERE v."userId" = p."userId" AND s.visible AND s."matchState" <> 'pending'
						AND CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END = p.target
						ORDER BY v."updatedAt" DESC, v."workId" LIMIT 1
					)
					ORDER BY h."createdAt" DESC, h.id DESC LIMIT 1), false) AS current,
				ARRAY(SELECT json_build_object('admin', COALESCE(m.username, l."adminId"), 'createdAt', l."createdAt",
					'excluded', l.excluded, 'reason', l.reason)
					FROM work_score_decision l LEFT JOIN "user" m ON m.id = l."adminId"
					WHERE l."eventId" = p."eventId" ORDER BY l.id DESC LIMIT 10) AS history
			FROM page p ORDER BY p."createdAt" DESC, p."eventId" DESC`,
			[ps.state, '%' + sqlLikeEscape(ps.query?.trim() ?? '') + '%', ps.offset]);
			return rows.map(({ createdAt, ...row }) => ({ ...row, createdAt: createdAt.toISOString() }));
		});
	}
}
