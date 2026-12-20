/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { DI } from '@/di-symbols.js';
import { WorkSyncService } from '@/core/WorkSyncService.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { workDetails } from '@/misc/work-details.js';
import { creditSources } from '@/misc/work-relations.js';

const text = { type: 'string', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: false,
	limit: { duration: 60000, max: 30 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			id: { type: 'integer', optional: false, nullable: false },
			title: text, cover: text, releaseDate: text, isbn: text,
			pages: { type: 'integer', optional: false, nullable: false }, summary: text,
		},
	},
	errors: {
		noSuchVolume: {
			message: 'No such volume.',
			code: 'NO_SUCH_VOLUME',
			id: '9a0a13cd-934e-47ec-967f-cdb5bf4ac73a',
		},
		unavailable: {
			message: 'Volume information unavailable.',
			code: 'VOLUME_UNAVAILABLE',
			id: 'b6e21dc5-0c9d-4f2a-96c1-7f93daa538a7',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' },
		volumeId: { type: 'integer', minimum: 1, maximum: 2147483647 },
	},
	required: ['workId', 'volumeId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
		private service: WorkSyncService,
	) {
		super(meta, paramDef, async (ps) => {
			const rows = await this.db.getRepository(MiCommunityWork).createQueryBuilder('s')
				.innerJoin(MiCommunityWork, 'w', "(s.id = w.id OR (s.matchState = 'linked' AND s.matchId = w.id))")
				.innerJoin(MiCommunityWork, 'entry', "w.id = CASE WHEN entry.matchState = 'linked' THEN entry.matchId ELSE entry.id END")
				.where("entry.id = :id AND entry.visible AND entry.matchState <> 'pending'", { id: ps.workId })
				.andWhere("w.visible AND w.matchState IN ('single', 'separate') AND s.visible")
				.addSelect(['s.matchState', 's.lockedFields', 's.volumeData'])
				.orderBy('s.id', 'ASC').getMany();
			const work = rows.find(row => row.matchState !== 'linked');
			if (!work) throw new ApiError(meta.errors.noSuchVolume);
			const linked = rows.filter(row => row !== work);
			const details = workDetails(work, linked);
			const unlocked = creditSources(work, linked, details.linkedSources);
			const volume = unlocked.find(row => row.volumeData?.some(item => item.id === ps.volumeId))?.volumeData?.find(item => item.id === ps.volumeId);
			if (!volume) throw new ApiError(meta.errors.noSuchVolume);
			const result = await this.service.volumeDetail(ps.volumeId).catch(() => null);
			if (!result) throw new ApiError(meta.errors.unavailable);
			return result;
		});
	}
}
