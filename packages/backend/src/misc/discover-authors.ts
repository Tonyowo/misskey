/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import type { FollowingsRepository, NotesRepository, UsersRepository, MiUser } from '@/models/_.js';
import { MiNote } from '@/models/Note.js';
import type { IdService } from '@/core/IdService.js';
import type { QueryService } from '@/core/QueryService.js';
import { normalizeTag } from '@/misc/normalize-tag.js';

type Options = { interests?: string[]; onlyInterests: boolean; limit: number; offset: number };

export async function discoverAuthors(users: UsersRepository, following: FollowingsRepository, notes: NotesRepository,
	ids: IdService, filters: QueryService, me: { id: string }, options: Options): Promise<(MiUser & { sample?: MiNote })[]> {
	const since = Date.now() - ms('7days');
	const interests = options.interests?.map(normalizeTag).filter(tag => tag.trim() && !tag.includes('\0'));
	if (options.onlyInterests && !interests?.length) return [];

	const followed = following.createQueryBuilder('following')
		.select('following.followeeId')
		.where('following.followerId = :viewer');
	const query = users.createQueryBuilder('user')
		.where('user.host IS NULL AND user.movedToUri IS NULL AND user.isExplorable = TRUE')
		.andWhere('user.isLocked = FALSE AND user.isBot = FALSE AND user.isSuspended = FALSE AND user.isDeleted = FALSE')
		.andWhere('user.id != :viewer', { viewer: me.id })
		.andWhere(`user.id NOT IN (${followed.getQuery()})`)
		.andWhere('NOT EXISTS (SELECT 1 FROM follow_request req WHERE req."followerId" = :viewer AND req."followeeId" = user.id)');
	filters.generateMutedUserQueryForUsers(query, me);
	filters.generateBlockQueryForUsers(query, me);

	const active = 'user.updatedAt >= :date';
	query.setParameter('date', new Date(since));
	if (interests?.length) {
		// Reduce matching posts to one per author before pagination. Posting alone
		// qualifies a creator even if their profile timestamp is stale.
		const matches = notes.createQueryBuilder('note')
			.select('note.userId', 'author').addSelect('MAX(note.id)', 'latest')
			.where('note.tags && :interests AND note.id >= :since')
			.andWhere("note.visibility = 'public' AND note.userHost IS NULL AND note.channelId IS NULL")
			.andWhere('note.replyId IS NULL AND note.renoteId IS NULL AND note.cw IS NULL')
			.andWhere('jsonb_array_length(note."replyVisibleContents") = 0')
			.groupBy('note.userId');
		query.leftJoin('(' + matches.getQuery() + ')', 'hits',
			'hits.author = user.id AND user.makeNotesHiddenBefore IS NULL AND user.makeNotesFollowersOnlyBefore IS NULL')
			.leftJoinAndMapOne('user.sample', MiNote, 'sample', 'sample.id = hits.latest')
			.setParameters({ interests, since: ids.gen(since) })
			.andWhere(options.onlyInterests ? '(sample.id IS NOT NULL OR user.tags && :interests)' : '(sample.id IS NOT NULL OR user.tags && :interests OR ' + active + ')')
			.addSelect('CASE WHEN sample.id IS NOT NULL THEN 0 WHEN user.tags && :interests THEN 1 ELSE 2 END', 'priority')
			.orderBy('priority', 'ASC').addOrderBy('sample.id', 'DESC', 'NULLS LAST');
	} else {
		query.andWhere(active);
	}
	return query.addOrderBy('user.updatedAt', 'DESC', 'NULLS LAST').addOrderBy('user.id', 'DESC')
		.limit(options.limit).offset(options.offset).getMany();
}
