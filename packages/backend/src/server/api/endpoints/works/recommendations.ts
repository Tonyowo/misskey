/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { catalogueCategory } from '@/misc/work-catalogue.js';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MiMeta } from '@/models/Meta.js';
import { RegistryApiService } from '@/core/RegistryApiService.js';
import { candidateVotes, latestVotes, peerVotes, pickedVotes, reviewAccess } from '@/misc/work-ratings.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const number = { type: 'number', optional: false, nullable: false } as const;
const reasons = ['interest', 'following', 'peer', 'similar', 'gem', 'featured', 'discover'] as const;
const preferences = ['prefer', 'less', 'normal'] as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			cold: { type: 'boolean', optional: false, nullable: false },
			categories: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: { id: text, name: text, preference: { ...text, enum: preferences } },
				},
			},
			hiddenMore: { type: 'boolean', optional: false, nullable: false },
			hidden: {
				type: 'array', optional: false, nullable: false,
				items: { type: 'object', optional: false, nullable: false, properties: { id: text, title: text } },
			},
			items: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						id: text, title: text, category: text, categoryName: text, cover: text, count: number, average: number,
						reason: { ...text, enum: reasons }, because: text,
					},
				},
			},
		},
	},
} as const;

export const paramDef = { type: 'object', properties: { hiddenOffset: { type: 'integer', minimum: 0, maximum: 2147483647, default: 0 } }, required: [] } as const;

type Pick = {
	id: string; title: string; category: string; categoryName: string; cover: string;
	count: number; average: number; reason: typeof reasons[number]; because: string;
};

// Use the same canonical votes and review visibility as the detail page.
// Shelf entries suppress repeats, but only public high scores influence affinity.
const recommendations = latestVotes('member') + `,
	mine AS (
		SELECT r.primary_id, ${catalogueCategory('w')} AS category, w.title, r.score, r."reviewedAt", r.review <> '' AND r.score >= 8 AS favorite
		FROM latest r JOIN community_work w ON w.id = r.primary_id WHERE r."userId" = $2
	), seeds AS (
		SELECT DISTINCT ON (category) category, title FROM mine WHERE favorite
		ORDER BY category, score DESC, "reviewedAt" DESC, primary_id
	), shared AS (${peerVotes}), peers AS (
		SELECT r."userId" FROM shared r JOIN "user" u ON u.id = r."userId"
		WHERE r."userId" <> $2 AND r.score >= 8 AND r.review <> '' ${reviewAccess}
			AND u."isExplorable" AND NOT u."isLocked" AND u."movedToUri" IS NULL AND u.host IS NULL
		GROUP BY r."userId" ORDER BY COUNT(*) DESC, r."userId" LIMIT 50
	), matches AS (
		SELECT "userId" FROM peers UNION SELECT "followeeId" FROM following WHERE "followerId" = $2
	), selected AS (${pickedVotes}), signals AS (
		SELECT r.primary_id, BOOL_OR(f.id IS NOT NULL AND r."reviewedAt" >= now() - interval '30 days') AS followed,
			COUNT(peers."userId") AS matches
		FROM selected r LEFT JOIN peers ON peers."userId" = r."userId"
		LEFT JOIN following f ON f."followerId" = $2 AND f."followeeId" = r."userId"
		WHERE r.score >= 8 AND r.review <> '' ${reviewAccess}
		GROUP BY r.primary_id
	), hidden AS (
		SELECT CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END AS id
		FROM work_preference p JOIN community_work s ON p.key = 'work:' || s.id
		WHERE p."userId" = $2 AND p.value = 'hide'
	), available AS (
		SELECT w.id, ${catalogueCategory('w')} AS category, w.featured, seeds.title AS seed, signals.followed, signals.matches,
			COALESCE(pref.value, 'normal') AS preference,
			(w.category = ANY($4::varchar[]) OR w.parent = ANY($4::varchar[]) OR lower(w.tag) = ANY($5::varchar[])) AS interest,
			row_number() OVER (PARTITION BY ${catalogueCategory('w')} ORDER BY (lower(w.tag) = ANY($5::varchar[])) DESC,
				signals.followed DESC NULLS LAST, signals.matches DESC NULLS LAST, w.featured DESC, md5(w.id::text || $6)) AS sample
		FROM community_work w
		LEFT JOIN work_preference pref ON pref."userId" = $2 AND pref.key = 'category:' || ${catalogueCategory('w')}
		LEFT JOIN seeds ON seeds.category = ${catalogueCategory('w')}
		LEFT JOIN signals ON signals.primary_id = w.id
		WHERE w.visible AND ${catalogueCategory('w')} IS NOT NULL AND w."matchState" IN ('single', 'separate')
			AND NOT EXISTS (SELECT 1 FROM mine WHERE primary_id = w.id)
			AND NOT EXISTS (SELECT 1 FROM hidden WHERE hidden.id = w.id)
	), pool AS (
		SELECT * FROM available WHERE sample <= 32
	), votes AS (${candidateVotes}), scores AS (
		SELECT primary_id, COUNT(*)::int AS count, ROUND(AVG(score), 1)::float8 AS average
		FROM votes WHERE score > 0 GROUP BY primary_id
	), candidates AS (
		SELECT p.*, COALESCE(sc.count, 0) AS count, COALESCE(sc.average, 0) AS average,
			sc.count BETWEEN 3 AND 9 AND sc.average >= 8 AS gem
		FROM pool p LEFT JOIN scores sc ON sc.primary_id = p.id
	), ranked AS (
		SELECT *, CASE WHEN followed THEN 'following' WHEN matches > 0 THEN 'peer'
			WHEN seed IS NOT NULL THEN 'similar' WHEN preference = 'prefer' OR interest THEN 'interest'
			WHEN gem THEN 'gem' WHEN featured THEN 'featured' ELSE 'discover' END AS reason,
			CASE preference WHEN 'prefer' THEN 100 WHEN 'less' THEN -200 ELSE 0 END
			+ CASE WHEN followed THEN 36 ELSE 0 END + LEAST(COALESCE(matches, 0), 3) * 10
			+ CASE WHEN seed IS NOT NULL THEN 18 ELSE 0 END + CASE WHEN interest THEN 16 ELSE 0 END
			+ CASE WHEN gem THEN 12 WHEN featured THEN 8 ELSE 0 END
			+ (average - 6) * count / (count + 5) AS weight
		FROM candidates
	), varied AS (
		SELECT *, row_number() OVER (PARTITION BY category ORDER BY weight DESC, md5(id::text || $6)) AS slot
		FROM ranked
	)
	SELECT v.id, w.title, w.cover, ${catalogueCategory('w')} AS category, w."categoryName", v.count, v.average, v.reason,
		CASE WHEN v.reason = 'similar' THEN v.seed ELSE '' END AS because
	FROM varied v JOIN community_work w ON w.id = v.id
	ORDER BY v.weight - (v.slot - 1) * 24 DESC, md5(v.id::text || $6) LIMIT 24`;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, @Inject(DI.meta) settings: MiMeta, registry: RegistryApiService) {
		super(meta, paramDef, async (ps, me) => {
			const [keys, categories, hidden] = await Promise.all([
				registry.getAllKeysOfScope(me.id, null, ['client', 'community', 'topics']),
				db.query<{ id: string; name: string; preference: typeof preferences[number] }[]>(`
					SELECT ${catalogueCategory('w')} AS id, MIN(w."categoryName") AS name, COALESCE(p.value, 'normal') AS preference
					FROM community_work w LEFT JOIN work_preference p ON p."userId" = $1 AND p.key = 'category:' || ${catalogueCategory('w')}
					WHERE w.visible AND ${catalogueCategory('w')} IS NOT NULL AND w."matchState" IN ('single', 'separate')
					GROUP BY 1, p.value ORDER BY MIN(w.position), 1`, [me.id]),
				db.query<{ id: string; title: string }[]>(`
					SELECT w.id, w.title FROM work_preference p JOIN community_work s ON p.key = 'work:' || s.id
					JOIN community_work w ON w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
					WHERE p."userId" = $1 AND p.value = 'hide' AND w.visible AND ${catalogueCategory('w')} IS NOT NULL AND w."matchState" IN ('single', 'separate')
					GROUP BY w.id ORDER BY MAX(p."updatedAt") DESC, w.id LIMIT 51 OFFSET $2`, [me.id, ps.hiddenOffset]),
			]);
			const topics = new Set(keys.filter(key => key.startsWith('tag:')).slice(0, 200).map(key => key.slice(4)));
			const interests = (settings.interestCategories ?? []).filter(row => !row.hidden &&
				[row.name, ...row.topics, ...row.keywords].some(name => topics.has(name.normalize('NFKC').toLowerCase()))).map(row => row.id);
			const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
			const items = await db.query<Pick[]>(recommendations, [me.id, me.id, settings.ugcVisibilityForVisitor, interests, [...topics], day]);
			const cold = !categories.some(row => row.preference !== 'normal') && !items.some(item => ['following', 'peer', 'similar', 'interest'].includes(item.reason));
			return { cold, categories, hidden: hidden.slice(0, 50), hiddenMore: hidden.length > 50, items };
		});
	}
}
