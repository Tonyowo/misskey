/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiUserProfile, ACHIEVEMENT_TYPES } from '@/models/UserProfile.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';

export const meta = {
	tags: ['account'],
	requireCredential: true,
	secure: true,
	prohibitMoved: true,
	errors: {
		conflict: {
			message: 'Achievement display settings changed.',
			code: 'HONORS_CHANGED',
			id: '3cbb48b3-29d5-4ea8-8f0b-84b69ef7c181',
		},
	},
	res: { type: 'object', ref: 'MeDetailed', optional: false, nullable: false },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		revision: { type: 'string', nullable: true, maxLength: 36 },
		worn: { type: 'array', maxItems: 3, uniqueItems: true, items: { type: 'string', enum: ACHIEVEMENT_TYPES } },
		hidden: { type: 'array', maxItems: ACHIEVEMENT_TYPES.length, uniqueItems: true, items: { type: 'string', enum: ACHIEVEMENT_TYPES } },
	},
	required: ['revision', 'worn', 'hidden'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) db: DataSource,
		events: GlobalEventService,
		users: UserEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			await db.transaction(async manager => {
				const profile = await manager.findOneOrFail(MiUserProfile, { where: { userId: me.id }, lock: { mode: 'pessimistic_write' } });
				const earned = new Set(profile.achievements.map(a => a.name));
				if ((profile.honorSettings?.revision ?? null) !== ps.revision ||
					ps.hidden.some(name => !earned.has(name)) ||
					ps.worn.some(name => !earned.has(name) || ps.hidden.includes(name))) {
					throw new ApiError(meta.errors.conflict);
				}
				await manager.update(MiUserProfile, me.id, { honorSettings: { revision: randomUUID(), hidden: ps.hidden, worn: ps.worn } });
			});
			events.publishInternalEvent('localUserUpdated', { id: me.id });
			const updated = await users.pack(me.id, me, { schema: 'MeDetailed' });
			events.publishMainStream(me.id, 'meUpdated', updated);
			return updated;
		});
	}
}
