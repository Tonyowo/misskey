/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { lockWorkLinks } from '@/core/WorkSyncService.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { MiWorkAwardVote } from '@/models/WorkAwardVote.js';
import { awardWindow, nominees } from '@/misc/work-awards.js';
import { workIdParam } from '@/misc/work-ratings.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 20 },
	errors: {
		invalid: { message: 'Ballot closed or nomination unavailable.', code: 'INVALID_AWARD_VOTE', id: 'f08ce441-1776-4dc2-b9a3-95257630439c' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		year: { type: 'integer', minimum: 2026, maximum: 9999 },
		category: { type: 'string', minLength: 1, maxLength: 40, pattern: '^[^\\u0000]*$' },
		previous: { ...workIdParam, nullable: true },
		workId: { ...workIdParam, nullable: true },
	},
	required: ['year', 'category', 'workId', 'previous'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => db.transaction(async manager => {
			await lockWorkLinks(manager);
			const window = awardWindow(Date.now());
			if (window.cancelled || me.isBot || window.year !== ps.year || window.phase !== 'vote') throw new ApiError(meta.errors.invalid);
			const key = { year: ps.year, category: ps.category, userId: me.id };
			const legacyKey = { ...key, category: 'screen' };
			const legacy = ps.category === 'film' || ps.category === 'tv'
				? await manager.findOneBy(MiWorkAwardVote, legacyKey) : null;
			const mapped = legacy && await manager.existsBy(MiCommunityWork, { id: legacy.workId, category: ps.category });
			const old = await manager.findOneBy(MiWorkAwardVote, key) ?? (mapped ? legacy : null);
			if ((old?.workId ?? null) === ps.workId) return;
			if ((old?.workId ?? null) !== ps.previous) throw new ApiError(meta.errors.invalid);
			if (mapped) await manager.delete(MiWorkAwardVote, legacyKey);
			if (ps.workId === null) {
				await manager.delete(MiWorkAwardVote, key);
				return;
			}
			const rows = await nominees(manager, window, ps.category);
			if (!rows.some(row => row.id === ps.workId && row.category === ps.category)) throw new ApiError(meta.errors.invalid);
			await manager.upsert(MiWorkAwardVote, { ...key, workId: ps.workId }, ['year', 'category', 'userId']);
		}));
	}
}
