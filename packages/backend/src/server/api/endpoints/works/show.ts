/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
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
			return { ...scored, schedule: snapshot?.dates ?? [], scheduleCheckedAt: snapshot?.checkedAt ?? '', linkedSources: linked.flatMap(row => row.sourceUrl ? [row.sourceUrl] : []) };
		});
	}
}
