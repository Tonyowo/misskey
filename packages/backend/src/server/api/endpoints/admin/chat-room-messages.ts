/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { ChatService } from '@/core/ChatService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { ChatEntityService } from '@/core/entities/ChatEntityService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['admin'], requireCredential: true, requireModerator: true, secure: true,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: { type: 'object', optional: false, nullable: false, ref: 'ChatMessageLiteForRoom' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		roomId: { type: 'string', format: 'misskey:id' },
		untilId: { type: 'string', format: 'misskey:id' },
		limit: { type: 'integer', minimum: 1, maximum: 50, default: 30 },
	},
	required: ['roomId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(chat: ChatService, entities: ChatEntityService, logs: ModerationLogService) {
		super(meta, paramDef, async (ps, me) => {
			const room = await chat.findRoomById(ps.roomId);
			if (!room) return [];
			await logs.log(me, 'moderateChatRoom', { action: 'review', roomId: room.id });
			return entities.packMessagesLiteForRoom(await chat.roomTimeline(room.id, ps.limit, null, ps.untilId));
		});
	}
}
