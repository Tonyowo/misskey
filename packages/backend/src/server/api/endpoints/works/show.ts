/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { roleSchema } from '@/misc/work-cast.js';
import { scheduleSchema, workSchedules } from '@/misc/work-schedule.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { scoredWorkSchema, scoreWorks } from '@/misc/work-ratings.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['works'],
	requireCredential: false,
	res: {
		...scoredWorkSchema,
		properties: {
			...scoredWorkSchema.properties,
			cast: { type: 'array', optional: false, nullable: false, items: roleSchema },
			relatedWorks: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						id: scoredWorkSchema.properties.id, title: scoredWorkSchema.properties.title,
						categoryName: scoredWorkSchema.properties.categoryName, cover: scoredWorkSchema.properties.cover,
						year: scoredWorkSchema.properties.year,
					},
				},
			},
			episodeGuide: {
				...scheduleSchema,
				items: {
					...scheduleSchema.items,
					properties: { ...scheduleSchema.items.properties, title: { type: 'string', optional: false, nullable: false } },
				},
			},
			schedule: scheduleSchema, scheduleCheckedAt: { type: 'string', optional: false, nullable: false },
			releaseDate: { type: 'string', optional: false, nullable: false },
			nextEpisodeDate: { type: 'string', optional: false, nullable: false },
			linkedSources: { type: 'array', optional: false, nullable: false, items: { type: 'string' } },
		},
	},
	errors: {
		noSuchWork: {
			message: 'No such work.',
			code: 'NO_SUCH_WORK',
			id: '8bc71211-c5ff-4e8a-bcf8-6a656935e481',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		characterId: { type: 'integer', minimum: 1, maximum: 2147483647 },
		workId: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' },
	},
	required: ['workId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async (ps) => {
			const repo = this.db.getRepository(MiCommunityWork);
			const entry = await repo.findOne({
				where: { id: ps.workId, visible: true }, select: { id: true, matchId: true, matchState: true },
			});
			if (!entry || entry.matchState === 'pending') throw new ApiError(meta.errors.noSuchWork);
			const id = entry.matchState === 'linked' ? entry.matchId : entry.id;
			const work = id && await repo.findOneBy({ id, visible: true, matchState: In(['single', 'separate']) });
			if (!work) throw new ApiError(meta.errors.noSuchWork);
			const linked = await repo.findBy({ matchId: work.id, matchState: 'linked', visible: true });
			const [scored] = await scoreWorks(this.db.manager, [work]);
			const snapshot = (await workSchedules(this.db, [work])).get(work.id);
			const credits = await repo.find({
				where: [
					{ id: work.id, visible: true, matchState: In(['single', 'separate']) },
					{ matchId: work.id, visible: true, matchState: 'linked' },
				],
				select: { id: true, castData: true }, order: { id: 'ASC' },
			});
			const cast = (credits.find(c => c.id === work.id)?.castData ?? credits.find(c => c.castData?.length)?.castData) ?? [];
			const relatedWorks = ps.characterId && cast.some(c => c.id === ps.characterId)
				? await this.db.query<Pick<MiCommunityWork, 'id' | 'title' | 'cover' | 'categoryName' | 'year'>[]>(`
					SELECT DISTINCT w.id, w.title, w.cover, w."categoryName", w.year
					FROM community_work s JOIN community_work w ON
						w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
					WHERE s.visible AND s."matchState" IN ('linked', 'single', 'separate') AND $1 = ANY(s."castIds")
						AND w.visible AND w."matchState" IN ('single', 'separate') AND w.id <> $2
					ORDER BY w.year DESC, w.id LIMIT 12`, [ps.characterId, work.id]) : [];
			return { ...scored, cast, relatedWorks, episodeGuide: snapshot?.guide ?? [], schedule: snapshot?.dates ?? [], scheduleCheckedAt: snapshot?.checkedAt ?? '', linkedSources: linked.flatMap(row => row.sourceUrl ? [row.sourceUrl] : []) };
		});
	}
}
