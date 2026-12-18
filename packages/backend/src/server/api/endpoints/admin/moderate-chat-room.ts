/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import type { ChatMessagesRepository, ChatRoomMembershipsRepository, ChatRoomsRepository } from '@/models/_.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { ChatService } from '@/core/ChatService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['admin'], requireCredential: true, requireModerator: true, secure: true, prohibitMoved: true,
	limit: { duration: 60000, max: 60 },
	errors: {
		invalid: { message: 'Unavailable group, message or member.', code: 'INVALID_GROUP_TARGET', id: 'cfbc297a-a3af-4e6a-8430-acd89b294221' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		roomId: { type: 'string', format: 'misskey:id' },
		messageId: { type: 'string', format: 'misskey:id' },
		userId: { type: 'string', format: 'misskey:id' },
		action: { type: 'string', enum: ['pause', 'resume', 'mute', 'unmute', 'remove'] },
		reason: { type: 'string', minLength: 1, maxLength: 300, pattern: '\\S' },
	},
	required: ['roomId', 'action', 'reason'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.chatRoomsRepository) rooms: ChatRoomsRepository,
		@Inject(DI.chatMessagesRepository) messages: ChatMessagesRepository,
		@Inject(DI.chatRoomMembershipsRepository) members: ChatRoomMembershipsRepository,
		events: GlobalEventService,
		chat: ChatService,
		logs: ModerationLogService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const { action, roomId, userId, messageId } = ps;
			const reason = ps.reason.trim();
			const invalid = new ApiError(meta.errors.invalid);
			if (action === 'remove') {
				if (!messageId) throw invalid;
				const message = await messages.findOneBy({ id: messageId, toRoomId: roomId, type: 'message' });
				if (!message || message.toUserId != null) throw invalid;
				if (!await chat.deleteMessage(message, { actor: me, reason })) throw invalid;
				return;
			}

			await rooms.manager.transaction(async manager => {
				const room = await manager.getRepository(rooms.target).findOne({ where: { id: roomId }, lock: { mode: 'pessimistic_write' } });
				if (!room) throw invalid;
				if (action === 'pause' || action === 'resume') {
					if (room.isArchived === (action === 'pause')) throw invalid;
					await manager.getRepository(rooms.target).update(roomId, { isArchived: action === 'pause' });
					await logs.log(me, 'moderateChatRoom', { action, roomId, reason }, manager);
				} else {
					if (!userId || userId === room.ownerId) throw invalid;
					const repo = manager.getRepository(members.target);
					const member = await repo.findOne({ where: { roomId, userId }, lock: { mode: 'pessimistic_write' } });
					if (!member) throw invalid;
					const muted = member.speakMutedUntil ? member.speakMutedUntil.getTime() > Date.now() : member.speakMutedById != null;
					if (muted === (action === 'mute') || (muted && member.speakMutedById != null)) throw invalid;
					await repo.update(member.id, {
						speakMutedById: null,
						speakMutedUntil: action === 'mute' ? new Date(Date.now() + 86400000) : null,
						speakMuteReason: null,
					});
					await logs.log(me, 'moderateChatRoom', { action, roomId, reason, userId }, manager);
				}
			});
			events.publishChatRoomStream(roomId, 'roomModerated', null);
		});
	}
}
