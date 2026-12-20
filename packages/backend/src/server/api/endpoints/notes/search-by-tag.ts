/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Brackets } from 'typeorm';
import { Inject, Injectable } from '@nestjs/common';
import type { NotesRepository } from '@/models/_.js';
import { MiHashtag } from '@/models/Hashtag.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { applyNoteSearchMode, chronologicalUntil, noteSearchParams, searchScore } from '@/misc/note-search.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { QueryService } from '@/core/QueryService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { DI } from '@/di-symbols.js';

export const meta = {
	tags: ['notes', 'hashtags'],
	requireCredential: false,

	res: {
		type: 'array',
		optional: false, nullable: false,
		items: {
			type: 'object',
			optional: false, nullable: false,
			ref: 'Note',
		},
	},
} as const;

export const paramDef = {
	allOf: [
		{
			anyOf: [
				{
					type: 'object',
					properties: {
						tag: { type: 'string', minLength: 1, maxLength: 128 },
					},
					required: ['tag'],
				},
				{
					type: 'object',
					properties: {
						query: {
							type: 'array',
							description: 'The outer arrays are chained with OR, the inner arrays are chained with AND.',
							items: {
								type: 'array',
								items: {
									type: 'string',
									minLength: 1,
									maxLength: 128,
								},
								minItems: 1,
							},
							minItems: 1,
						},
					},
					required: ['query'],
				},
			],
		},
		{
			type: 'object',
			properties: {
				reply: { type: 'boolean', nullable: true, default: null },
				renote: { type: 'boolean', nullable: true, default: null },
				withFiles: {
					type: 'boolean',
					default: false,
					description: 'Only show notes that have attached files.',
				},
				mine: { type: 'boolean', default: false, description: 'Only the signed-in user’s posts. Returns no results for guests.' },
				discovery: { type: 'boolean', default: false, description: 'Only local public originals from discoverable human authors.' },
				publicOnly: {
					type: 'boolean',
					default: false,
					description: 'Only include public notes outside channels.',
				},
				poll: { type: 'boolean', nullable: true, default: null },
				...noteSearchParams,
				sinceId: { type: 'string', format: 'misskey:id' },
				untilId: { type: 'string', format: 'misskey:id' },
				sinceDate: { type: 'integer' },
				untilDate: { type: 'integer' },
				limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
			},
		},
	],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private noteEntityService: NoteEntityService,
		private queryService: QueryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if (ps.mine && !me) return [];
			const query = this.queryService.makePaginationQuery(this.notesRepository.createQueryBuilder('note'), ps.sinceId, chronologicalUntil(ps, ps.untilId), ps.sinceDate, ps.untilDate)
				.innerJoinAndSelect('note.user', 'user')
				.leftJoinAndSelect('note.reply', 'reply')
				.leftJoinAndSelect('note.renote', 'renote')
				.leftJoinAndSelect('reply.user', 'replyUser')
				.leftJoinAndSelect('renote.user', 'renoteUser');

			if (ps.mine && me) query.andWhere('note.userId = :topicAuthor', { topicAuthor: me.id });
			query.andWhere("note.visibility IN ('public', 'home')");
			this.queryService.restrictDiscoveryNotes(query);
			this.queryService.generateVisibilityQuery(query, me);
			if (me == null) this.queryService.generateUgcVisibilityQueryForVisitor(query);
			this.queryService.generateBaseNoteFilteringQuery(query, me);

			const groups = ('tag' in ps ? [[ps.tag]] : ps.query).map(tags => tags.map(normalizeTag));
			// Tags are bound as array parameters. PostgreSQL text cannot represent NUL.
			if (groups.some(tags => tags.some(tag => tag.includes('\0')))) return [];

			// Expand aliases for a single topic or a union of topic subscriptions.
			if (groups.every(group => group.length === 1)) {
				const repo = this.notesRepository.manager.getRepository(MiHashtag);
				const names = groups.flat();
				const aliases = await repo.createQueryBuilder('h').select(['h.name', 'h.topicTarget'])
					.where('h.topicTarget IS NOT NULL AND (h.name IN (:...names) OR h.topicTarget IN (:...names))', { names }).getMany();
				const targets = aliases.filter(h => names.includes(h.name)).map(h => h.topicTarget!);
				if (targets.length) {
					const siblings = await repo.createQueryBuilder('h').select('h.name').where('h.topicTarget IN (:...targets)', { targets }).getMany();
					groups.push(...targets.map(t => [t]), ...siblings.map(h => [h.name]));
				}
				groups.push(...aliases.map(h => [h.name]));
			}

			// A subscription feed is an OR of single tags. Array overlap avoids a long chain of predicates.
			if (groups.length > 1 && groups.every(tags => tags.length === 1)) {
				query.andWhere('note.tags && :topics', { topics: groups.flat() });
			} else {
				query.andWhere(new Brackets(qb => {
					for (const [index, tags] of groups.entries()) {
						// Each group must contain all its tags. TypeORM shares parameter names across brackets.
						const name = `topicGroup${index}`;
						qb.orWhere(`note.tags @> :${name}`, { [name]: tags });
					}
				}));
			}

			if (ps.discovery) {
				query.andWhere('note.userHost IS NULL AND note.replyId IS NULL AND note.renoteId IS NULL');
				query.andWhere('user.isExplorable = TRUE AND user.isBot = FALSE AND user.isDeleted = FALSE');
			}
			if (ps.publicOnly || ps.discovery) {
				if (me) {
					this.queryService.generateBlockedUserQueryForNotes(query, me, { outgoing: true });
					this.queryService.generateBlockedUserQueryForNotes(query, me, { outgoing: true, noteColumn: 'renote' });
				}
				query.andWhere('note.visibility = :topicVisibility', { topicVisibility: 'public' });
				query.andWhere('note.channelId IS NULL');
			}

			if (ps.reply != null) {
				if (ps.reply) {
					query.andWhere('note.replyId IS NOT NULL');
				} else {
					query.andWhere('note.replyId IS NULL');
				}
			}

			if (ps.renote != null) {
				if (ps.renote) {
					query.andWhere('note.renoteId IS NOT NULL');
				} else {
					query.andWhere('note.renoteId IS NULL');
				}
			}

			if (ps.withFiles) {
				query.andWhere('note.fileIds != \'{}\'');
			}

			if (ps.poll != null) {
				if (ps.poll) {
					query.andWhere('note.hasPoll = TRUE');
				} else {
					query.andWhere('note.hasPoll = FALSE');
				}
			}

			applyNoteSearchMode(query, ps, ps.untilId);
			const notes = await query.limit(ps.limit).getMany();

			const packed = await this.noteEntityService.packMany(notes, me);
			if (ps.searchMode === 'popular') {
				for (const [index, note] of notes.entries()) packed[index].searchScore = searchScore(note);
			}
			return packed;
		});
	}
}
