/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { NotesRepository } from '@/models/_.js';
import { popularOrder } from '@/misc/community-hot.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { DI } from '@/di-symbols.js';
import { FeaturedService } from '@/core/FeaturedService.js';
import { isUserRelated } from '@/misc/is-user-related.js';
import { CacheService } from '@/core/CacheService.js';
import { IdService } from '@/core/IdService.js';
import { QueryService } from '@/core/QueryService.js';

export const meta = {
	tags: ['notes'],

	requireCredential: false,
	allowGet: true,
	cacheSec: 60,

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
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
		untilId: { type: 'string', format: 'misskey:id' },
		period: { type: 'string', enum: ['day', 'week'], description: 'Rank local public originals over the last 24 hours or 7 days. Ignored for channels.' },
		community: { type: 'boolean', default: false, description: 'Include a small pool of recent public posts from emerging local authors.' },
		channelId: { type: 'string', nullable: true, format: 'misskey:id' },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	private globalNotesRankingCache: string[] = [];
	private globalNotesRankingCacheLastFetchedAt = 0;
	private cachedWindow = -1;
	private emergingIds: string[] | null = null;

	// Cache only candidate IDs. Recheck visibility and viewer exclusions on every request.
	private readonly charts = new Map<string, { expires: number; ids: Promise<string[]> }>();

	private chart(period: string) {
		const now = Date.now();
		const cached = this.charts.get(period);
		if (cached && cached.expires > now) return cached.ids;
		const hours = period === 'week' ? 168 : 24;
		const ids = this.notesRepository.query(`
			WITH originals AS MATERIALIZED (
				SELECT n.id, n."userId", jsonb_array_length(n."replyVisibleContents") = 0 AS open
				FROM note n JOIN "user" u ON u.id = n."userId"
				WHERE n.id > $1 AND n."userHost" IS NULL AND n.visibility = 'public'
				AND n."channelId" IS NULL AND n."replyId" IS NULL AND n."renoteId" IS NULL
				AND u."isExplorable" AND NOT u."isBot" AND NOT u."isSuspended" AND NOT u."isDeleted"
			), actions AS (
				SELECT "noteId" AS target, "userId" AS actor, 1 AS weight FROM note_reaction WHERE id > $1
				UNION ALL SELECT "noteId", "userId", 0 FROM note_favorite WHERE id > $1
				UNION ALL SELECT "replyId", "userId", 3 FROM note WHERE id > $1 AND "replyId" IS NOT NULL AND visibility = 'public'
				UNION ALL SELECT "renoteId", "userId", 2 FROM note WHERE id > $1 AND "renoteId" IS NOT NULL AND visibility = 'public'
			), participants AS (
				SELECT o.id, o."userId", a.actor, max(a.weight) AS weight, bool_or(a.weight = 0) AS saved
				FROM actions a JOIN originals o ON o.id = a.target JOIN "user" u ON u.id = a.actor
				WHERE o."userId" <> a.actor AND (o.open OR a.weight <> 3)
				AND u.host IS NULL AND NOT u."isBot" AND NOT u."isSuspended" AND NOT u."isDeleted"
				GROUP BY o.id, o."userId", a.actor
			)
			SELECT id, "userId", (sum(weight) + CASE WHEN count(*) FILTER (WHERE saved) >= 3
				THEN least(count(*) FILTER (WHERE saved), 10) ELSE 0 END)::int AS points
			FROM participants GROUP BY id, "userId" HAVING sum(weight) > 0
		`, [this.idService.gen(now - hours * 3600000)]).then((rows: { id: string; userId: string; points: number }[]) =>
			popularOrder(rows, id => (now - this.idService.parse(id).date.getTime()) / 3600000, hours));
		this.charts.set(period, { expires: now + 60000, ids });
		ids.catch(() => {
			if (this.charts.get(period)?.ids === ids) this.charts.delete(period);
		});
		return ids;
	}

	private async emerging(): Promise<string[]> {
		// Bound the scan and allow at most one recent work per author.
		const rows = await this.notesRepository.createQueryBuilder('note')
			.innerJoin('note.user', 'author')
			.select(['note.id', 'note.userId'])
			.where('note.id > :recent', { recent: this.idService.gen(Date.now() - 7 * 86400000) })
			.andWhere("note.visibility = 'public' AND note.userHost IS NULL AND note.channelId IS NULL")
			.andWhere('note.replyId IS NULL AND note.renoteId IS NULL AND note.cw IS NULL')
			.andWhere('jsonb_array_length(note."replyVisibleContents") = 0')
			.andWhere('(cardinality(note.tags) > 0 OR cardinality(note.fileIds) > 0)')
			.andWhere('author.isExplorable = TRUE AND author.notesCount <= 20 AND author.isBot = FALSE')
			.andWhere('author.isSuspended = FALSE AND author.isDeleted = FALSE')
			.orderBy('note.id', 'DESC').limit(100).getMany();
		const authors = new Map<string, string>();
		for (const note of rows) {
			if (this.globalNotesRankingCache.includes(note.id)) continue;
			if (!authors.has(note.userId)) authors.set(note.userId, note.id);
			if (authors.size === 3) break;
		}
		return [...authors.values()];
	}

	constructor(
		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private idService: IdService,
		private cacheService: CacheService,
		private noteEntityService: NoteEntityService,
		private featuredService: FeaturedService,
		private queryService: QueryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			let noteIds: string[];
			if (ps.channelId) {
				noteIds = await this.featuredService.getInChannelNotesRanking(ps.channelId, 50);
			} else if (ps.period) {
				noteIds = await this.chart(ps.period);
			} else {
				const windowId = this.featuredService.globalWindow();
				if (this.cachedWindow !== windowId || Date.now() - this.globalNotesRankingCacheLastFetchedAt >= 5 * 60000) {
					this.globalNotesRankingCache = await this.featuredService.getGlobalNotesRanking(100);
					this.globalNotesRankingCacheLastFetchedAt = Date.now();
					this.cachedWindow = windowId;
					this.emergingIds = null;
				}
				noteIds = [...this.globalNotesRankingCache];
				if (ps.community && me) {
					this.emergingIds ??= await this.emerging();
					noteIds.push(...this.emergingIds);
				}
			}

			// Never change the shared ranking when applying a viewer's cursor.
			noteIds = [...new Set(noteIds)];
			if (ps.untilId) {
				if (ps.period && !ps.channelId) {
					const cursor = noteIds.indexOf(ps.untilId);
					if (cursor < 0) return [];
					noteIds = noteIds.slice(cursor + 1);
				} else {
					noteIds = noteIds.filter(id => id < ps.untilId!);
				}
			}
			if (noteIds.length === 0) {
				return [];
			}

			const [
				userIdsWhoMeMuting,
				userIdsWhoBlockingMe,
				userIdsMeBlocking,
			] = me ? await Promise.all([
				this.cacheService.userMutingsCache.fetch(me.id),
				this.cacheService.userBlockedCache.fetch(me.id),
				this.cacheService.userBlockingCache.fetch(me.id),
			]) : [new Set<string>(), new Set<string>(), new Set<string>()];

			const query = this.notesRepository.createQueryBuilder('note')
				.where('note.id IN (:...noteIds)', { noteIds: noteIds })
				.innerJoinAndSelect('note.user', 'user')
				.leftJoinAndSelect('note.reply', 'reply')
				.leftJoinAndSelect('note.renote', 'renote')
				.leftJoinAndSelect('reply.user', 'replyUser')
				.leftJoinAndSelect('renote.user', 'renoteUser')
				.leftJoinAndSelect('note.channel', 'channel');

			this.queryService.restrictDiscoveryNotes(query);
			this.queryService.generateVisibilityQuery(query, me);
			query.andWhere('user.isDeleted = FALSE');
			if (!ps.channelId) {
				query.andWhere("note.visibility = 'public' AND note.channelId IS NULL AND note.replyId IS NULL AND note.userHost IS NULL");
				if (ps.period) {
					query.andWhere('note.renoteId IS NULL');
					if (me) {
						this.queryService.generateMutedUserQueryForNotes(query, me);
						this.queryService.generateBlockedUserQueryForNotes(query, me);
						this.queryService.generateBlockedUserQueryForNotes(query, me, { outgoing: true });
					}
					query.orderBy('array_position(CAST(:ranking AS varchar[]), note.id::varchar)', 'ASC')
						.setParameter('ranking', noteIds).limit(ps.limit);
				}
				if (ps.community || ps.period) query.andWhere('user.isExplorable = TRUE AND user.isBot = FALSE');
			}

			this.queryService.generateBlockedHostQueryForNote(query);
			this.queryService.generateSuspendedUserQueryForNote(query);
			if (me == null) this.queryService.generateUgcVisibilityQueryForVisitor(query);

			const notes = (await query.getMany()).filter(note => {
				if (!ps.period && ps.community && !ps.channelId && !this.globalNotesRankingCache.includes(note.id)) {
					if (note.cw != null || note.replyVisibleContents.length || note.renoteId || note.user!.notesCount > 20) return false;
					if (!note.tags.length && !note.fileIds.length) return false;
				}
				for (const excluded of [userIdsMeBlocking, userIdsWhoBlockingMe, userIdsWhoMeMuting]) {
					if (me && (isUserRelated(note, excluded) || isUserRelated(note.renote, excluded))) return false;
				}

				return true;
			});

			if (ps.period && !ps.channelId) {
				const order = new Map(noteIds.map((id, index) => [id, index]));
				notes.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
			} else {
				notes.sort((a, b) => a.id > b.id ? -1 : 1);
			}

			return await this.noteEntityService.packMany(notes.slice(0, ps.limit), me);
		});
	}
}
