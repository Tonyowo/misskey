/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Brackets } from 'typeorm';
import { Inject, Injectable } from '@nestjs/common';
import type { MiMeta, NotesRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import ActiveUsersChart from '@/core/chart/charts/active-users.js';
import { DI } from '@/di-symbols.js';
import { RoleService } from '@/core/RoleService.js';
import { CacheService } from '@/core/CacheService.js';
import { isUserRelated } from '@/misc/is-user-related.js';
import { IdService } from '@/core/IdService.js';
import { QueryService } from '@/core/QueryService.js';
import { MiLocalUser } from '@/models/User.js';
import { FanoutTimelineEndpointService } from '@/core/FanoutTimelineEndpointService.js';
import { ChannelMutingService } from '@/core/ChannelMutingService.js';
import { ApiError } from '../../error.js';

export const meta = {
	tags: ['notes'],

	res: {
		type: 'array',
		optional: false, nullable: false,
		items: {
			type: 'object',
			optional: false, nullable: false,
			ref: 'Note',
		},
	},

	errors: {
		ltlDisabled: {
			message: 'Local timeline has been disabled.',
			code: 'LTL_DISABLED',
			id: '45a6eb02-7695-4393-b023-dd3be9aaaefd',
		},

		bothWithRepliesAndWithFiles: {
			message: 'Specifying both withReplies and withFiles is not supported',
			code: 'BOTH_WITH_REPLIES_AND_WITH_FILES',
			id: 'dd9c8400-1cb5-4eef-8a31-200c5f933793',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		withFiles: { type: 'boolean', default: false },
		withRenotes: { type: 'boolean', default: true },
		withReplies: { type: 'boolean', default: false },
		groupReplies: { type: 'boolean', default: false },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
		sinceId: { type: 'string', format: 'misskey:id' },
		untilId: { type: 'string', format: 'misskey:id' },
		allowPartial: { type: 'boolean', default: false }, // true is recommended but for compatibility false by default
		sinceDate: { type: 'integer' },
		untilDate: { type: 'integer' },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.meta)
		private serverSettings: MiMeta,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private noteEntityService: NoteEntityService,
		private roleService: RoleService,
		private activeUsersChart: ActiveUsersChart,
		private idService: IdService,
		private cacheService: CacheService,
		private fanoutTimelineEndpointService: FanoutTimelineEndpointService,
		private queryService: QueryService,
		private channelMutingService: ChannelMutingService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const untilId = ps.untilId ?? (ps.untilDate ? this.idService.gen(ps.untilDate!) : null);
			const sinceId = ps.sinceId ?? (ps.sinceDate ? this.idService.gen(ps.sinceDate!) : null);

			const policies = await this.roleService.getUserPolicies(me ? me.id : null);
			if (!policies.ltlAvailable) {
				throw new ApiError(meta.errors.ltlDisabled);
			}

			if (ps.withReplies && ps.withFiles) throw new ApiError(meta.errors.bothWithRepliesAndWithFiles);

			if (!me) {
				if (untilId || sinceId || this.serverSettings.ugcVisibilityForVisitor === 'none' ||
					this.serverSettings.clientOptions.showTimelineForVisitor === false) return [];
				const preview = await this.getFromDb({
					untilId: null, sinceId: null, limit: Math.min(ps.limit, 10),
					withFiles: false, withReplies: false, groupReplies: false, withRenotes: false,
				}, null);
				const packed = await this.noteEntityService.packMany(preview, null);
				return packed.filter(note => !note.isHidden && !note.files?.some(file => file.isSensitive)).map(note => {
					const files = (note.files ?? []).flatMap(file => {
						if (!file.thumbnailUrl || file.thumbnailUrl === file.url) return [];
						return [{
							...file, url: file.thumbnailUrl, name: 'media', md5: '', folderId: null, userId: null,
							properties: { width: file.properties.width, height: file.properties.height },
						}];
					});
					return { ...note, files, fileIds: files.map(file => file.id) };
				}).filter(note => note.text || note.files.length > 0);
			}

			if (!this.serverSettings.enableFanoutTimeline) {
				const timeline = await this.getFromDb({
					untilId,
					sinceId,
					limit: ps.limit,
					withFiles: ps.withFiles,
					withReplies: ps.withReplies,
					groupReplies: ps.groupReplies,
					withRenotes: ps.withRenotes,
				}, me);

				process.nextTick(() => {
					if (me) {
						this.activeUsersChart.read(me);
					}
				});

				return await this.noteEntityService.packMany(timeline, me);
			}

			const blocked = me ? await this.cacheService.userBlockingCache.fetch(me.id) : null;
			const grouped = ps.groupReplies && !ps.withReplies;
			const timeline = await this.fanoutTimelineEndpointService.timeline({
				untilId,
				sinceId,
				limit: ps.limit,
				allowPartial: ps.allowPartial,
				me,
				discovery: true,
				useDbFallback: this.serverSettings.enableFanoutTimelineDbFallback,
				redisTimelines:
					ps.withFiles ? ['localTimelineWithFiles']
					: ps.withReplies ? ['localTimeline', 'localTimelineWithReplies']
					: me && !ps.groupReplies ? ['localTimeline', `localTimelineWithReplyTo:${me.id}`]
					: ['localTimeline'],
				// Only a direct follow-up by the root author is a continuation.
				// A commenter replying to their own comment belongs in the thread.
				alwaysIncludeMyNotes: !grouped,
				noteFilter: note => {
					if (blocked && (isUserRelated(note, blocked) || isUserRelated(note.renote, blocked))) return false;
					return !grouped || note.replyId == null || (note.reply?.userId === note.userId && note.reply.replyId == null);
				},
				excludePureRenotes: !ps.withRenotes,
				dbFallback: async (untilId, sinceId, limit) => await this.getFromDb({
					untilId,
					sinceId,
					limit,
					withFiles: ps.withFiles,
					withReplies: ps.withReplies,
					groupReplies: ps.groupReplies,
					withRenotes: ps.withRenotes,
				}, me),
			});

			process.nextTick(() => {
				if (me) {
					this.activeUsersChart.read(me);
				}
			});

			return timeline;
		});
	}

	private async getFromDb(ps: {
		sinceId: string | null,
		untilId: string | null,
		limit: number,
		withFiles: boolean,
		withReplies: boolean,
		groupReplies: boolean,
		withRenotes: boolean,
	}, me: MiLocalUser | null) {
		const query = this.queryService.makePaginationQuery(this.notesRepository.createQueryBuilder('note'),
			ps.sinceId, ps.untilId)
			.andWhere('(note.visibility = \'public\') AND (note.userHost IS NULL) AND (note.channelId IS NULL)')
			.innerJoinAndSelect('note.user', 'user')
			.leftJoinAndSelect('note.reply', 'reply')
			.leftJoinAndSelect('note.renote', 'renote')
			.leftJoinAndSelect('reply.user', 'replyUser')
			.leftJoinAndSelect('renote.user', 'renoteUser');

		if (!me) {
			query.andWhere('note.replyId IS NULL AND note.renoteId IS NULL AND note.cw IS NULL')
				.andWhere("note.replyVisibleContents = '[]'::jsonb")
				.andWhere('note.hasPoll = FALSE AND cardinality(note.mentions) = 0')
				.andWhere('user.requireSigninToViewContents = FALSE AND user.isSuspended = FALSE AND user.isDeleted = FALSE')
				.andWhere('NOT EXISTS (SELECT 1 FROM drive_file f WHERE f.id = ANY(note."fileIds") AND f."isSensitive")');
		}
		this.queryService.restrictDiscoveryNotes(query);
		this.queryService.generateVisibilityQuery(query, me);
		this.queryService.generateBaseNoteFilteringQuery(query, me);
		if (me) {
			this.queryService.generateMutedUserRenotesQueryForNotes(query, me);
			this.queryService.generateBlockedUserQueryForNotes(query, me, { outgoing: true });
			this.queryService.generateBlockedUserQueryForNotes(query, me, { outgoing: true, noteColumn: 'renote' });

			const mutedChannelIds = await this.channelMutingService
				.list({ requestUserId: me.id }, { idOnly: true })
				.then(x => x.map(x => x.id));
			if (mutedChannelIds.length > 0) {
				query.andWhere(new Brackets(qb => {
					qb.orWhere('note.renoteChannelId IS NULL')
						.orWhere('note.renoteChannelId NOT IN (:...mutedChannelIds)', { mutedChannelIds });
				}));
			}
		}

		if (ps.withFiles) {
			query.andWhere('note.fileIds != \'{}\'');
		}

		if (!ps.withRenotes) {
			// Keep DB-only and fallback pages consistent with isQuote in the fanout filter.
			query.andWhere(new Brackets(qb => {
				qb.where('note.renoteId IS NULL')
					.orWhere('note.text IS NOT NULL')
					.orWhere('note.cw IS NOT NULL')
					.orWhere('note.replyId IS NOT NULL')
					.orWhere('note.hasPoll')
					.orWhere("note.fileIds != '{}'")
					.orWhere("note.replyVisibleContents != '[]'::jsonb");
			}));
		}

		if (!ps.withReplies) {
			query.andWhere(new Brackets(qb => {
				qb
					.where('note.replyId IS NULL') // 返信ではない
					.orWhere(new Brackets(qb => {
						qb // 返信だけど投稿者自身への返信
							.where('note.replyId IS NOT NULL')
							.andWhere('note.replyUserId = note.userId');
						if (ps.groupReplies) qb.andWhere('reply.replyId IS NULL');
					}));
			}));
		}

		return await query.limit(ps.limit).getMany();
	}
}
