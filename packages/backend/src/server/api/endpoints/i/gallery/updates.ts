/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { GalleryPostsRepository } from '@/models/_.js';
import { MiRegistryItem } from '@/models/RegistryItem.js';
import { QueryService } from '@/core/QueryService.js';
import { DI } from '@/di-symbols.js';

export const meta = {
	tags: ['account', 'gallery'],
	requireCredential: true,
	kind: 'read:account',
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				userId: { type: 'string', format: 'id', optional: false, nullable: false },
				postId: { type: 'string', format: 'id', optional: false, nullable: false },
				series: { type: 'string', optional: false, nullable: false },
				username: { type: 'string', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.galleryPostsRepository)
		private galleryPostsRepository: GalleryPostsRepository,
		private queryService: QueryService,
	) {
		super(meta, paramDef, async (_ps, me, token) => {
			// Only new chapters published after the bookmark count. Edits do not notify again.
			const query = this.galleryPostsRepository.createQueryBuilder('post')
				.innerJoin('post.user', 'user')
				.innerJoin(MiRegistryItem, 'saved', `saved.userId = :viewer AND saved.domain IS NOT DISTINCT FROM :domain AND saved.scope = :scope
					AND saved.value ->> 'userId' = post.userId AND saved.value ->> 'series' = post.creation ->> 'series'
					AND saved.key = post.userId || ':' || (post.creation ->> 'series')`)
				.leftJoin(MiRegistryItem, 'seen', 'seen.userId = :viewer AND seen.domain IS NOT DISTINCT FROM :domain AND seen.scope = :seenScope AND seen.key = saved.key')
				.leftJoin(MiRegistryItem, 'allSeen', `allSeen.userId = :viewer AND allSeen.domain IS NOT DISTINCT FROM :domain AND allSeen.scope = :seenScope AND allSeen.key = '*'`)
				.andWhere(`post.id > COALESCE(allSeen.value ->> 'postId', '')`)
				.andWhere('post.userId <> :viewer AND user.isDeleted = FALSE AND user.isSuspended = FALSE')
				.andWhere('post.id > saved.id')
				.andWhere(`post.id > COALESCE(seen.value ->> 'postId', '')`)
				.setParameters({
					viewer: me.id,
					domain: token?.id ?? null,
					scope: ['client', 'community', 'gallery_series'],
					seenScope: ['client', 'community', 'gallery_seen'],
				})
				.select('post.userId', 'userId')
				.addSelect('user.username', 'username')
				.addSelect(`post.creation ->> 'series'`, 'series')
				.addSelect('MAX(post.id)', 'postId')
				.groupBy('post.userId')
				.addGroupBy('user.username')
				.addGroupBy(`post.creation ->> 'series'`)
				.orderBy('MAX(post.id)', 'DESC')
				.limit(100);
			this.queryService.generateMutedUserQueryForUsers(query, me);
			this.queryService.generateBlockQueryForUsers(query, me);
			return await query.getRawMany<{ userId: string; username: string; series: string; postId: string }>();
		});
	}
}
