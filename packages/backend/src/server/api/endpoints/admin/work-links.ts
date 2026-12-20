/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { roleSchema, voiceIssueKinds, voiceIssues, withVoiceVerifications } from '@/misc/work-cast.js';
import { voiceRevision } from '@/misc/work-voice-verifications.js';
import { workRevision } from '@/misc/community-works.js';
import { MiCommunityWork, workFields } from '@/models/CommunityWork.js';
import { communityWorkSchema } from '@/models/json-schema/community-work.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';

const states = ['pending', 'linked', 'separate', 'single'] as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'read:admin:meta',
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				work: communityWorkSchema,
				voiceIssues: {
					type: 'array', optional: true, nullable: false,
					items: {
						type: 'object', optional: false, nullable: false,
						properties: {
							key: { type: 'string', optional: false, nullable: false },
							role: { type: 'string', optional: false, nullable: false },
							actor: { type: 'string', optional: false, nullable: false },
							labels: { type: 'array', optional: false, nullable: false, items: { type: 'string' } },
							kind: { type: 'string', optional: false, nullable: false, enum: voiceIssueKinds },
						},
					},
				},
				voiceCast: { type: 'array', optional: true, nullable: false, items: roleSchema },
				reviewedActors: { type: 'array', optional: true, nullable: false, items: { type: 'string' } },
				revision: { type: 'string', optional: false, nullable: false },
				lockedFields: { type: 'array', optional: false, nullable: false, items: { type: 'string', enum: workFields } },
				hidden: { type: 'boolean', optional: false, nullable: false },
				target: { ...communityWorkSchema, nullable: true },
				state: { type: 'string', enum: states, optional: false, nullable: false },
				explicit: { type: 'boolean', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		voiceWorkId: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' },
		state: { type: 'string', enum: [...states, 'voiceQueue'] },
		query: { type: 'string', maxLength: 120, pattern: '^[^\\u0000]*$' },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
		hidden: { type: 'boolean', default: false },
		limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
	},
	required: ['state'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async (ps) => {
			const query = this.db.getRepository(MiCommunityWork).createQueryBuilder('w')
				.leftJoinAndMapOne('w.target', MiCommunityWork, 't', 't.id = w.matchId')
				.addSelect(['w.bangumiRef', 't.bangumiRef', 'w.visible', 'w.matchState', 'w.matchId',
					'w.adminHidden', 'w.sourceBlocked', 'w.lockedFields'])
				.where('w.sourceUrl IS NOT NULL');
			if (ps.voiceWorkId) query.addSelect(['w.castData', 'w.voiceReviews', 'w.voiceVersion']).andWhere('w.id = :id', { id: ps.voiceWorkId });
			const queue = ps.state === 'voiceQueue';
			if (queue) {
				query.addSelect(['w.castData', 'w.voiceReviews'])
					.andWhere("w.category = 'anime' AND w.visible AND NOT w.sourceBlocked AND NOT w.adminHidden")
					.andWhere("w.sourceUrl ~ '^https://bgm[.]tv/subject/[1-9][0-9]*$' AND w.castData IS NOT NULL")
					.andWhere("jsonb_path_exists(w.castData, '$[*].actors[*]')");
				if (ps.query?.trim()) query.andWhere('(w.searchText LIKE :term OR t.searchText LIKE :term OR w.castSearch LIKE :term OR lower(w.title) LIKE :term)', {
					term: '%' + sqlLikeEscape(ps.query.trim().normalize('NFKC').toLowerCase()) + '%',
				});
			} else if (ps.hidden) query.andWhere('w.adminHidden = true');
			else query.andWhere('w.matchState = :state AND w.visible = true', { state: ps.state });
			if (!queue && ps.query?.trim()) query.andWhere('(w.searchText LIKE :term OR t.searchText LIKE :term)', {
				term: '%' + sqlLikeEscape(ps.query.trim().normalize('NFKC').toLowerCase()) + '%',
			});
			const rows = await query.orderBy('w.id', 'ASC').offset(ps.offset).limit(ps.limit).getMany();
			return rows.map((work: MiCommunityWork & { target?: MiCommunityWork }) => {
				const { castData, voiceReviews, voiceVersion, target, lockedFields, matchState, adminHidden, ...entry } = work;
				const explicit = !!target && (entry.bangumiRef != null && entry.bangumiRef === target.sourceUrl || target.bangumiRef === entry.sourceUrl);
				const revision = workRevision(work);
				const voice = queue ? {
					voiceIssues: voiceIssues(castData ?? [], work.sourceUrl, voiceReviews),
				} : ps.voiceWorkId ? {
					voiceCast: withVoiceVerifications(castData ?? [], work.sourceUrl, voiceReviews),
					reviewedActors: Object.keys(voiceReviews ?? {}),
					revision: voiceRevision(revision, castData, voiceReviews, voiceVersion),
				} : {};
				return { work: entry, target: target ?? null, state: matchState, explicit, hidden: adminHidden, lockedFields, revision, ...voice };
			});
		});
	}
}
