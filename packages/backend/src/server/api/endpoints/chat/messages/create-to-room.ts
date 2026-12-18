/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import ms from 'ms';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { GetterService } from '@/server/api/GetterService.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { ChatMessageConflictError, ChatNotAllowedError, ChatReplyUnavailableError, ChatService } from '@/core/ChatService.js';
import type { DriveFilesRepository, MiUser } from '@/models/_.js';

export const meta = {
	tags: ['chat'],

	requireCredential: true,

	prohibitMoved: true,

	kind: 'write:chat',

	limit: {
		duration: ms('1hour'),
		max: 500,
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		ref: 'ChatMessageLiteForRoom',
	},

	errors: {
		repeatedLink: { message: 'Repeated link. Try again later.', code: 'REPEATED_CHAT_LINK', id: '24449788-60d3-4ef5-b837-7278a252589b' },
		paused: { message: 'This group is paused.', code: 'ROOM_PAUSED', id: '3f8eddd5-55dc-494f-b476-bf0d9fceff11' },
		replyUnavailable: {
			message: 'The referenced message is unavailable in this conversation.',
			code: 'CHAT_REPLY_UNAVAILABLE',
			id: '318141d7-e058-4f79-b2e3-1de8609e2f93',
		},
		messageConflict: {
			message: 'The client message ID was already used for a different or deleted message.',
			code: 'CHAT_MESSAGE_CONFLICT',
			id: 'b50448b6-2ae3-4bd9-a77b-d5ac4b4b6366',
		},

		chatWriteDenied: {
			message: 'Your role does not allow sending chat messages.',
			code: 'ROLE_PERMISSION_DENIED',
			kind: 'permission',
			id: '1412ee26-19b7-40ad-a080-b8fe9ce4a325',
		},

		noSuchRoom: {
			message: 'No such room.',
			code: 'NO_SUCH_ROOM',
			id: '8098520d-2da5-4e8f-8ee1-df78b55a4ec6',
		},

		noSuchFile: {
			message: 'No such file.',
			code: 'NO_SUCH_FILE',
			id: 'b6accbd3-1d7b-4d9f-bdb7-eb185bac06db',
		},

		contentRequired: {
			message: 'Content required. You need to set text or fileId.',
			code: 'CONTENT_REQUIRED',
			id: '340517b7-6d04-42c0-bac1-37ee804e3594',
		},
		mutedInRoom: {
			message: 'You are muted in this room.',
			code: 'MUTED_IN_ROOM',
			id: '67512792-fd66-4f82-a4ac-44ec9c75005e',
		},
		mentionAllForbidden: {
			message: 'You do not have permission to mention all room members.',
			code: 'MENTION_ALL_FORBIDDEN',
			id: '5380b754-af85-478d-9fa1-afea8ab55a09',
		},
		mentionAllRateLimited: {
			message: 'You can mention all room members only once every 10 minutes.',
			code: 'MENTION_ALL_RATE_LIMITED',
			id: 'bb596201-d273-495e-9357-2750666b39e7',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		clientMessageId: { type: 'string', pattern: '^[0-9a-f]{32}$', minLength: 32, maxLength: 32 },
		text: { type: 'string', nullable: true, maxLength: 2000 },
		replyId: { type: 'string', format: 'misskey:id' },
		fileId: { type: 'string', format: 'misskey:id' },
		toRoomId: { type: 'string', format: 'misskey:id' },
	},
	required: ['toRoomId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		private getterService: GetterService,
		private chatService: ChatService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if (!(await this.chatService.getChatAvailability(me.id)).write) {
				throw new ApiError(meta.errors.chatWriteDenied);
			}

			const room = await this.chatService.findRoomById(ps.toRoomId);
			if (room == null) {
				throw new ApiError(meta.errors.noSuchRoom);
			}

			let file = null;
			if (ps.fileId != null) {
				file = await this.driveFilesRepository.findOneBy({
					id: ps.fileId,
					userId: me.id,
				});

				if (file == null) {
					throw new ApiError(meta.errors.noSuchFile);
				}
			}

			// テキストが無いかつ添付ファイルも無かったらエラー
			if (ps.text == null && file == null) {
				throw new ApiError(meta.errors.contentRequired);
			}

			try {
				return await this.chatService.createMessageToRoom(me, room, {
					clientMessageId: ps.clientMessageId,
					replyId: ps.replyId,
					text: ps.text,
					file: file,
				});
			} catch (err) {
				if (err instanceof Error && err.message === 'room paused') throw new ApiError(meta.errors.paused);
				if (err instanceof Error && err.message === 'repeated link') throw new ApiError(meta.errors.repeatedLink);
				if (err instanceof ChatReplyUnavailableError) throw new ApiError(meta.errors.replyUnavailable);
				if (err instanceof ChatMessageConflictError) throw new ApiError(meta.errors.messageConflict);
				if (err instanceof ChatNotAllowedError) throw new ApiError(meta.errors.noSuchRoom);
				if (err instanceof Error && err.message === 'you are muted in the room') {
					throw new ApiError(meta.errors.mutedInRoom);
				}
				if (err instanceof Error && err.message === 'mention all is forbidden') {
					throw new ApiError(meta.errors.mentionAllForbidden);
				}
				if (err instanceof Error && err.message === 'mention all is rate limited') {
					throw new ApiError(meta.errors.mentionAllRateLimited);
				}

				throw err;
			}
		});
	}
}
