/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiNote } from '@/models/Note.js';
import { MiDiscussionVisit } from '@/models/EventEntry.js';
import { QueryService } from '@/core/QueryService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['notes'],
	requireCredential: true,
	secure: true,
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				note: { type: 'object', ref: 'Note', optional: false, nullable: false },
				threadId: { type: 'string', optional: false, nullable: false },
				commentId: { type: 'string', optional: false, nullable: false },
				participated: { type: 'boolean', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		tags: { type: 'array', maxItems: 100, items: { type: 'string', minLength: 1, maxLength: 128 } },
	},
	required: ['tags'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, filters: QueryService, notes: NoteEntityService) {
		super(meta, paramDef, async (ps, me) => {
			const tags = ps.tags.map(normalizeTag).filter(tag => tag.trim() && !tag.includes('\0'));
			if (!tags.length) return [];

			function visible() {
				const query = db.createQueryBuilder(MiNote, 'note')
					.innerJoinAndSelect('note.user', 'user')
					.where("note.visibility = 'public' AND note.userHost IS NULL AND note.channelId IS NULL")
					.andWhere('note.renoteId IS NULL')
					.andWhere('jsonb_array_length(note."replyVisibleContents") = 0')
					.andWhere('user.isDeleted = FALSE AND user.isSuspended = FALSE')
					.andWhere('user.makeNotesHiddenBefore IS NULL AND user.makeNotesFollowersOnlyBefore IS NULL');
				filters.generateBlockQueryForUsers(query, me);
				filters.generateMutedUserQueryForNotes(query, me);
				filters.generateMutedNoteThreadQuery(query, me);
				return query;
			}

			const roots = await visible().andWhere('note.replyId IS NULL AND note.tags && :tags', { tags })
				.andWhere('note.repliesCount > 0').orderBy('note.id', 'DESC').limit(100).getMany();
			if (!roots.length) return [];
			const ids = roots.map(root => root.id);
			// Traverse only visible chains. Rank per root so a busy thread cannot evict the others.
			const [sql, params] = visible().select(['note.id AS id', 'note."userId" AS author', 'note."threadId" AS root', 'note."replyId" AS parent'])
				.andWhere('note.threadId IN (:...ids)', { ids }).getQueryAndParameters();
			const viewer = '$' + (params.length + 1);
			const [visits, rows] = await Promise.all([
				db.manager.findBy(MiDiscussionVisit, { userId: me.id, noteId: In(ids) }),
				db.query<{ root: string; id: string; branch: string; joined: boolean }[]>(`
					WITH RECURSIVE eligible AS (${sql}), chain AS (
						SELECT *, id AS branch FROM eligible WHERE parent = root
						UNION ALL
						SELECT e.*, c.branch FROM eligible e JOIN chain c ON e.parent = c.id AND e.root = c.root
					), ranked AS (
						SELECT *, bool_or(author = ${viewer}) OVER (PARTITION BY root) AS joined FROM chain
					)
					SELECT DISTINCT ON (root) root, id, branch, joined FROM ranked
					WHERE author <> ${viewer} ORDER BY root, id DESC`, [...params, me.id]),
			]);
			const latest = new Map(visits.map(visit => [visit.noteId, visit.lastId]));
			const updates = new Map(rows.map(row => [row.root, row]));
			const ranked = roots.flatMap(root => {
				const update = updates.get(root.id);
				if (!update || update.id <= (latest.get(root.id) ?? '')) return [];
				const commentId = update.id;
				return commentId ? [{ root, commentId, threadId: update.branch, participated: root.userId === me.id || update.joined }] : [];
			}).sort((a, b) => Number(b.participated) - Number(a.participated) || b.commentId.localeCompare(a.commentId)).slice(0, 6);
			const packed = await notes.packMany(ranked.map(item => item.root), me);
			return ranked.flatMap(({ root, ...item }, i) => packed[i]?.id === root.id && !packed[i].isHidden ? [{ ...item, note: packed[i] }] : []);
		});
	}
}
