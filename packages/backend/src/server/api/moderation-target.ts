/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { RoleService } from '@/core/RoleService.js';
import type { MiUser } from '@/models/User.js';
import { ApiError } from './error.js';

export const targetErrors = {
	noSuchUser: {
		message: 'No such user.',
		code: 'NO_SUCH_USER',
		id: 'd0a676df-9ca6-4a01-bab1-ea52ba449a50',
		httpStatusCode: 404,
	},
	protectedAccount: {
		message: 'This account is protected.',
		code: 'PROTECTED_ACCOUNT',
		id: 'f361a6ea-d311-4421-9c2e-bd683297eb97',
		kind: 'permission',
		httpStatusCode: 403,
	},
} as const;

export async function moderationTarget(user: MiUser | null, actorId: string, roles: RoleService): Promise<MiUser> {
	if (!user) throw new ApiError(targetErrors.noSuchUser);
	if (user.id === actorId || (user.host == null && user.username.includes('.')) || await roles.isModerator(user)) {
		throw new ApiError(targetErrors.protectedAccount);
	}
	return user;
}
