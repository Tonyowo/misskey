/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MiMeta } from '@/models/Meta.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { communityWorkSchema } from '@/models/json-schema/community-work.js';
import { latestVotes, reviewAccess } from '@/misc/work-ratings.js';

export const meta = {
	tags: ['works'],
	requireCredential: false,
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				work: communityWorkSchema,
					reviewId: { type: 'string', optional: false, nullable: false },
				score: { type: 'number', optional: false, nullable: false },
				review: { type: 'string', optional: false, nullable: false },
				spoiler: { type: 'boolean', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { userId: { type: 'string', format: 'misskey:id' } },
	required: ['userId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, @Inject(DI.meta) settings: MiMeta) {
		super(meta, paramDef, async (ps, me) => {
			const rows = await db.query<{ primary_id: string; reviewId: string; score: number; review: string; spoiler: boolean }[]>(latestVotes('member') + `
				SELECT primary_id, "reviewId", score, spoiler, CASE WHEN spoiler THEN '' ELSE review END AS review FROM latest r
				WHERE showcase AND review <> '' ${reviewAccess} ORDER BY "reviewedAt" DESC, primary_id LIMIT 6`,
			[ps.userId, me?.id ?? null, settings.ugcVisibilityForVisitor]);
			if (!rows.length) return [];
			const works = await db.manager.findBy(MiCommunityWork, {
				id: In(rows.map(row => row.primary_id)), visible: true, matchState: In(['single', 'separate']),
			});
			return rows.flatMap(({ primary_id, reviewId, score, review, spoiler }) => {
				const work = works.find(item => item.id === primary_id);
				return work ? [{ work, reviewId, score, review, spoiler }] : [];
			});
		});
	}
}
