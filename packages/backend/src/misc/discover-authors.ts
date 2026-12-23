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
	// Aggregate first so a prolific account still consumes one position.
	const recent = notes.createQueryBuilder('note')
		.select('note.userId', 'author').addSelect('MAX(note.id)', 'latest')
		.where('note.id >= :since')
		.andWhere("note.visibility = 'public' AND note.userHost IS NULL AND note.channelId IS NULL")
		.andWhere('note.replyId IS NULL AND note.renoteId IS NULL AND note.cw IS NULL')
		.andWhere('jsonb_array_length(note."replyVisibleContents") = 0')
		.groupBy('note.userId');
	if (interests?.length) recent.addSelect('MAX(note.id) FILTER (WHERE note.tags && :interests)', 'matched');
	query.leftJoin('(' + recent.getQuery() + ')', 'hits',
		'hits.author = user.id AND user.makeNotesHiddenBefore IS NULL AND user.makeNotesFollowersOnlyBefore IS NULL')
		.setParameters({ date: new Date(since), since: ids.gen(since) });

	let priority = 'CASE WHEN hits.latest IS NOT NULL THEN 2 ELSE 3 END';
	if (interests?.length) {
		query.setParameter('interests', interests)
			.leftJoinAndMapOne('user.sample', MiNote, 'sample', 'sample.id = hits.matched');
		const match = '(hits.matched IS NOT NULL OR user.tags && :interests)';
		query.andWhere(options.onlyInterests ? match : '(' + match + ' OR ' + active + ')');
		priority = 'CASE WHEN hits.matched IS NOT NULL THEN 0 WHEN user.tags && :interests THEN 1 WHEN hits.latest IS NOT NULL THEN 2 ELSE 3 END';
	} else {
		query.andWhere(active);
	}

	// Interleave two community members and one official within each relevance
	// tier before OFFSET. Gaps cost no rows when either pool is exhausted.
	const official = `COALESCE("user"."verification"->>'kind' = 'official', false)`;
	const latest = interests?.length ? 'hits.matched DESC NULLS LAST, ' : '';
	const rank = `ROW_NUMBER() OVER (PARTITION BY ${priority}, ${official}
		ORDER BY ${latest}hits.latest DESC NULLS LAST, "user"."updatedAt" DESC NULLS LAST, "user".id DESC)`;
	return query.addSelect(priority, 'priority')
		.addSelect(`CASE WHEN ${official} THEN 3 * ${rank} ELSE ${rank} + (${rank} - 1) / 2 END`, 'slot')
		.orderBy('priority', 'ASC').addOrderBy('slot', 'ASC')
		.limit(options.limit).offset(options.offset).getMany();
}
