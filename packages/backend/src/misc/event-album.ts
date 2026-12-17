/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { MiNote } from '@/models/Note.js';
import { MiEventEntry } from '@/models/EventEntry.js';
import type { MiAnnouncement } from '@/models/Announcement.js';
import type { QueryService } from '@/core/QueryService.js';
import { normalizeTag } from '@/misc/normalize-tag.js';

export function albumOpen(event: MiAnnouncement, viewer: string | undefined) {
	return event.userId == null && event.title.startsWith('【活动】') && event.eventTarget?.startsWith('album:') &&
		event.isActive && (!event.autoArchiveAt || event.autoArchiveAt.getTime() > Date.now()) &&
		(!event.forExistingUsers || (viewer != null && viewer < event.id));
}

export function albumKey(event: MiAnnouncement, note: MiNote) {
	return createHash('sha256').update(JSON.stringify([
		event.id, event.title, event.text, event.imageUrl, event.eventTarget, event.forExistingUsers, event.autoArchiveAt,
		note.id, note.userId, note.updatedAt, note.text, note.fileIds,
	])).digest('hex');
}

export function albumQuery(manager: EntityManager, filters: QueryService, event: MiAnnouncement, me: { id: string } | null) {
	const query = manager.createQueryBuilder(MiNote, 'note')
		.innerJoinAndSelect('note.user', 'user')
		.leftJoinAndMapOne('note.entry', MiEventEntry, 'entry', 'entry.noteId = note.id AND entry.announcementId = :event', { event: event.id })
		.where('note.tags @> :tags', { tags: [normalizeTag(event.eventTarget!.slice(6))] })
		.andWhere("note.visibility = 'public' AND note.userHost IS NULL AND note.channelId IS NULL")
		.andWhere('note.cw IS NULL AND note.replyId IS NULL AND note.renoteId IS NULL')
		.andWhere('jsonb_array_length(note."replyVisibleContents") = 0')
		.andWhere('user.isDeleted = FALSE AND user.isSuspended = FALSE AND user.isBot = FALSE')
		.andWhere('user.makeNotesHiddenBefore IS NULL AND user.makeNotesFollowersOnlyBefore IS NULL')
		.andWhere(`NOT EXISTS (SELECT 1 FROM unnest(note.tags) AS tag WHERE tag ~ '_ep[0-9]+$')`)
		.andWhere('cardinality(note.fileIds) > 0')
		.andWhere(`(SELECT count(*) FROM drive_file f WHERE f.id = ANY(note."fileIds") AND f."userId" = note."userId"
			AND f.type LIKE 'image/%' AND NOT f."isSensitive") = cardinality(note."fileIds")`);
	filters.generateVisibilityQuery(query, me);
	if (me) {
		filters.generateMutedUserQueryForNotes(query, me);
		filters.generateBlockQueryForUsers(query, me);
	} else {
		filters.generateUgcVisibilityQueryForVisitor(query);
	}
	return query;
}
