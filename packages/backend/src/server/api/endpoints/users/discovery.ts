/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { UsersRepository, FollowingsRepository, NotesRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { IdService } from '@/core/IdService.js';
import { QueryService } from '@/core/QueryService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { discoverAuthors } from '@/misc/discover-authors.js';
import { DI } from '@/di-symbols.js';

export const meta = {
	tags: ['users'],

	requireCredential: true,
	limit: { duration: 60000, max: 90 },

	secure: true,

	description: 'Suggest local creators with a recent public post or matching profile tag, falling back to active users.',

	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				user: { type: 'object', ref: 'UserDetailed', optional: false, nullable: false },
				tag: { type: 'string', optional: false, nullable: true },
				note: { type: 'object', ref: 'Note', optional: false, nullable: true },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 20, default: 12 },
		offset: { type: 'integer', minimum: 0, default: 0 },
		onlyInterests: { type: 'boolean', default: false },
		interests: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 128 } },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.followingsRepository)
		private followingsRepository: FollowingsRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private idService: IdService,
		private noteEntityService: NoteEntityService,
		private userEntityService: UserEntityService,
		private queryService: QueryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const users = await discoverAuthors(this.usersRepository, this.followingsRepository, this.notesRepository,
				this.idService, this.queryService, me, ps);
			const [members, notes] = await Promise.all([
				this.userEntityService.packMany(users, me, { schema: 'UserDetailed' }),
				this.noteEntityService.packMany(users.flatMap(user => user.sample ? [user.sample] : []), me),
			]);
			const interests = ps.interests?.map(normalizeTag) ?? [];
			return users.flatMap(author => {
				const user = members.find(item => item.id === author.id);
				if (!user) return [];
				const note = notes.find(item => item.id === author.sample?.id && !item.isHidden) ?? null;
				const tag = interests.find(item => (note ? author.sample?.tags : author.tags)?.includes(item)) ?? null;
				if (!tag && ps.onlyInterests) return [];
				return [{ user, tag, note: tag ? note : null }];
			});
		});
	}
}
