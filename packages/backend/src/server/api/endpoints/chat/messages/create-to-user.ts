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
		ref: 'ChatMessageLiteFor1on1',
	},

	errors: {
		replyUnavailable: {
			message: 'The referenced message is unavailable in this conversation.',
			code: 'CHAT_REPLY_UNAVAILABLE',
			id: '52a73ca9-c8f8-46aa-9979-a138bab401f3',
		},
		messageConflict: {
			message: 'The client message ID was already used for a different or deleted message.',
			code: 'CHAT_MESSAGE_CONFLICT',
			id: '8997f483-b182-4227-9cf0-5e6ceba339f0',
		},

		chatWriteDenied: {
			message: 'Your role does not allow sending chat messages.',
			code: 'ROLE_PERMISSION_DENIED',
			kind: 'permission',
			id: 'd13f0364-2627-4f76-8701-2afea64ce788',
		},

		chatNotAllowed: {
			message: 'This conversation does not accept messages.',
			code: 'CHAT_NOT_ALLOWED',
			id: 'f93ba5e9-e6c7-4e02-a8dc-54eb86d46fa6',
		},

		recipientIsYourself: {
			message: 'You can not send a message to yourself.',
			code: 'RECIPIENT_IS_YOURSELF',
			id: '17e2ba79-e22a-4cbc-bf91-d327643f4a7e',
		},

		noSuchUser: {
			message: 'No such user.',
			code: 'NO_SUCH_USER',
			id: '11795c64-40ea-4198-b06e-3c873ed9039d',
		},

		noSuchFile: {
			message: 'No such file.',
			code: 'NO_SUCH_FILE',
			id: '4372b8e2-185d-4146-8749-2f68864a3e5f',
		},

		contentRequired: {
			message: 'Content required. You need to set text or fileId.',
			code: 'CONTENT_REQUIRED',
			id: '25587321-b0e6-449c-9239-f8925092942c',
		},

		youHaveBeenBlocked: {
			message: 'You cannot send a message because you have been blocked by this user.',
			code: 'YOU_HAVE_BEEN_BLOCKED',
			id: 'c15a5199-7422-4968-941a-2a462c478f7d',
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
		toUserId: { type: 'string', format: 'misskey:id' },
	},
	required: ['toUserId'],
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

			// Myself
			if (ps.toUserId === me.id) {
				throw new ApiError(meta.errors.recipientIsYourself);
			}

			const toUser = await this.getterService.getUser(ps.toUserId).catch(err => {
				if (err.id === '15348ddd-432d-49c2-8a5a-8069753becff') throw new ApiError(meta.errors.noSuchUser);
				throw err;
			});

			if (toUser.isDeleted || toUser.isSuspended || toUser.host != null) throw new ApiError(meta.errors.chatNotAllowed);

			try {
				return await this.chatService.createMessageToUser(me, toUser, {
					clientMessageId: ps.clientMessageId,
					replyId: ps.replyId,
					text: ps.text,
					file: file,
				});
			} catch (err) {
				if (err instanceof ChatReplyUnavailableError) throw new ApiError(meta.errors.replyUnavailable);
				if (err instanceof ChatMessageConflictError) throw new ApiError(meta.errors.messageConflict);
				if (err instanceof ChatNotAllowedError) throw new ApiError(meta.errors.chatNotAllowed);
				throw err;
			}
		});
	}
}
