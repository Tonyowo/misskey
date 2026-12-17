/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { lockWorkLinks } from '@/core/WorkSyncService.js';
import { ApiError } from '@/server/api/error.js';

const id = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' } as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'write:admin:meta',
	errors: {
		conflict: {
			message: 'Work link unavailable or changed.',
			code: 'WORK_LINK_CONFLICT',
			id: '066c826f-dbae-4203-8f1b-1c7e0e3af64a',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: id,
		targetId: id,
		previousId: id,
		expected: { type: 'string', enum: ['pending', 'linked', 'separate', 'single'] },
		action: { type: 'string', enum: ['linked', 'separate'] },
	},
	required: ['workId', 'targetId', 'expected', 'action'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async (ps) => {
			await this.db.transaction(async manager => {
				await lockWorkLinks(manager);
				const repo = manager.getRepository(MiCommunityWork);
				const rows = await repo.createQueryBuilder('w').addSelect(['w.matchId', 'w.matchState', 'w.visible'])
					.where('w.id IN (:...ids)', { ids: [ps.workId, ps.targetId] }).orderBy('w.id').setLock('pessimistic_write').getMany();
				const work = rows.find(entry => entry.id === ps.workId);
				const target = rows.find(entry => entry.id === ps.targetId);
				if (!work?.visible || !work.sourceUrl || !target || work.id === target.id || work.matchState !== ps.expected ||
					(ps.expected !== 'single' && work.matchId !== (ps.expected === 'separate' ? ps.previousId : target.id)) || ps.expected === ps.action ||
					(ps.action === 'separate' && ps.expected === 'single')) throw new ApiError(meta.errors.conflict);
				if (ps.action === 'linked') {
					// Never create chains, cycles, or links across distinct media.
					if (!target.visible || target.category !== work.category || !['single', 'separate'].includes(target.matchState) ||
						await repo.existsBy({ matchId: work.id, matchState: In(['linked', 'pending']) })) throw new ApiError(meta.errors.conflict);
				}
				await repo.update(work.id, { matchState: ps.action, autoLinked: false, matchId: target.id });
			});
		});
	}
}
