/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { IdService } from '@/core/IdService.js';
import { ApiError } from '@/server/api/error.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AchievementService } from '@/core/AchievementService.js';
import { ACHIEVEMENT_TYPES } from '@/models/UserProfile.js';

export const meta = {
	requireCredential: true,
	prohibitMoved: true,
	kind: 'write:account',
	errors: {
		notEarned: {
			message: 'The achievement requirement has not been met.',
			code: 'ACHIEVEMENT_NOT_EARNED',
			id: '635a0ff9-815d-4dcf-8951-724544042846',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		name: { type: 'string', enum: ACHIEVEMENT_TYPES },
	},
	required: ['name'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private achievementService: AchievementService,
		idService: IdService,
	) {
		super(meta, paramDef, async (ps, me) => {
			// Only a real favorite event can grant this to the author.
			if (ps.name === 'myNoteFavorited1') throw new ApiError(meta.errors.notEarned);
			const anniversary = /^passedSinceAccountCreated([123])$/.exec(ps.name);
			if (anniversary) {
				const date = idService.parse(me.id).date;
				date.setUTCFullYear(date.getUTCFullYear() + Number(anniversary[1]));
				if (date.getTime() > Date.now()) throw new ApiError(meta.errors.notEarned);
			}
			if (!await this.achievementService.create(me.id, ps.name)) throw new ApiError(meta.errors.notEarned);
		});
	}
}
