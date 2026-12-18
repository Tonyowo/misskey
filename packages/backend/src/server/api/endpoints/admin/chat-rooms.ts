/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Brackets, In, IsNull, MoreThan } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { ChatRoomMembershipsRepository, ChatRoomsRepository } from '@/models/_.js';
import { MiChatMessage } from '@/models/ChatMessage.js';
import { ChatEntityService } from '@/core/entities/ChatEntityService.js';
import { IdService } from '@/core/IdService.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['admin'], requireCredential: true, requireModerator: true, secure: true,
	limit: { duration: 60000, max: 90 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				room: { type: 'object', ref: 'ChatRoom', optional: false, nullable: false },
				staffMutes: {
					type: 'array', optional: false, nullable: false,
					items: {
						type: 'object', optional: false, nullable: false,
						properties: {
							userId: { type: 'string', optional: false, nullable: false },
							username: { type: 'string', optional: false, nullable: false },
						},
					},
				},
				lastActivity: { type: 'string', format: 'date-time', optional: false, nullable: true },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		query: { type: 'string', maxLength: 100 },
		untilId: { type: 'string', format: 'misskey:id' },
		limit: { type: 'integer', minimum: 1, maximum: 40, default: 20 },
	},
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.chatRoomsRepository) rooms: ChatRoomsRepository,
		@Inject(DI.chatRoomMembershipsRepository) members: ChatRoomMembershipsRepository,
		entities: ChatEntityService,
		ids: IdService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const query = rooms.createQueryBuilder('room')
				.innerJoinAndSelect('room.owner', 'owner')
				.addSelect(sub => sub.select('MAX(m.id)').from(MiChatMessage, 'm').where('m.toRoomId = room.id'), 'last_id')
				.orderBy('room.id', 'DESC').limit(ps.limit);
			if (ps.untilId) query.andWhere('room.id < :cursor', { cursor: ps.untilId });
			const term = ps.query?.trim();
			if (term) query.andWhere(new Brackets(q => {
				q.where('room.id = :id', { id: term })
					.orWhere('room.name ILIKE :pattern', { pattern: '%' + sqlLikeEscape(term) + '%' })
					.orWhere('owner.username ILIKE :owner', { owner: sqlLikeEscape(term.replace(/^@/, '')) + '%' });
			}));
			const result = await query.getRawAndEntities<{ last_id: string | null }>();
			const packed = await entities.packRooms(result.entities, me);
			const mutes = await members.find({
				where: { roomId: In(packed.map(r => r.id)), speakMutedById: IsNull(), speakMutedUntil: MoreThan(new Date()) },
				relations: { user: true },
				select: { roomId: true, userId: true, user: { username: true } },
			});
			return packed.map((room, i) => {
				const last = result.raw[i].last_id;
				const staffMutes = mutes.filter(m => m.roomId === room.id).map(m => ({ userId: m.userId, username: m.user?.username ?? m.userId }));
				return { room, staffMutes, lastActivity: last ? ids.parse(last).date.toISOString() : null };
			});
		});
	}
}
