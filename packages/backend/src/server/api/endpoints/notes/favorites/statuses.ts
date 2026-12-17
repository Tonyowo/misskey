/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { NoteFavoritesRepository } from '@/models/_.js';
import { QueryService } from '@/core/QueryService.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['notes', 'favorites'],
	requireCredential: true,
	kind: 'read:favorites',

	res: {
		type: 'array',
		optional: false, nullable: false,
		items: { type: 'string', format: 'id', optional: false, nullable: false },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		noteIds: {
			type: 'array', minItems: 1, maxItems: 100, uniqueItems: true,
			items: { type: 'string', format: 'misskey:id' },
		},
	},
	required: ['noteIds'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.noteFavoritesRepository)
		private noteFavoritesRepository: NoteFavoritesRepository,
		private queryService: QueryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			// Keep private state out of shared note payloads and timeline caches.
			const query = this.noteFavoritesRepository.createQueryBuilder('favorite')
				.select('favorite.noteId', 'noteId')
				.innerJoin('favorite.note', 'note')
				.where('favorite.userId = :meId', { meId: me.id })
				.andWhere('favorite.noteId IN (:...noteIds)', { noteIds: ps.noteIds });

			this.queryService.generateFavoriteVisibilityQuery(query, me);

			return (await query.getRawMany<{ noteId: string }>()).map(row => row.noteId);
		});
	}
}
