/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { ChatApprovalsRepository, UsersRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { ChatService } from '@/core/ChatService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['chat'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 120 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			user: { type: 'object', ref: 'UserDetailed', optional: false, nullable: false },
			hasReplyApproval: { type: 'boolean', optional: false, nullable: false },
		},
	},
	errors: {
		readDenied: { message: 'Chat is unavailable.', code: 'CHAT_READ_DENIED', id: '4964bbf9-76cc-4632-92ed-b610882713ea', kind: 'permission' },
		noSuchUser: { message: 'No such user.', code: 'NO_SUCH_USER', id: 'fda0ed01-ea68-4a05-9da2-71cf86376609' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { userId: { type: 'string', format: 'misskey:id' } },
	required: ['userId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.usersRepository) users: UsersRepository,
		@Inject(DI.chatApprovalsRepository) approvals: ChatApprovalsRepository,
		chat: ChatService,
		entities: UserEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const viewer = await chat.getChatAvailability(me.id);
			if (!viewer.read) throw new ApiError(meta.errors.readDenied);
			const peer = await users.findOneBy({ id: ps.userId, isSuspended: false, isDeleted: false });
			if (!peer || peer.id === me.id) throw new ApiError(meta.errors.noSuchUser);

			// An earlier invitation to reply can outlive the message that established it.
			// This lookup neither reads messages nor counts a profile visit.
			const user = await entities.pack(peer, me, { schema: 'UserDetailed' });
			const hasReplyApproval = viewer.write && peer.host == null && !user.isBlocked && !user.isBlocking && user.canChat &&
				await approvals.existsBy({ userId: peer.id, otherId: me.id });
			return { user, hasReplyApproval };
		});
	}
}
