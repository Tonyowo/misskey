/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { MiPasswordResetRequest } from '@/models/PasswordResetRequest.js';
import bcrypt from 'bcryptjs';
import { EmailService } from '@/core/EmailService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import type { UsersRepository, UserProfilesRepository, MiMeta } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { secureRndstr } from '@/misc/secure-rndstr.js';
import { RoleService } from '@/core/RoleService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';

export const meta = {
	tags: ['admin'],

	requireCredential: true,
	requireAdmin: true,
	secure: true,
	limit: { duration: 60 * 60 * 1000, max: 20 },
	description: 'Requires a first-party administrator session. Third-party access tokens are not accepted.',

	errors: {
		noSuchUser: {
			message: 'No such user.',
			code: 'NO_SUCH_USER',
			id: 'ccafc7fe-5074-4edd-9dc0-8ef9ef6a701d',
		},
		accessDenied: {
			message: 'Access denied.',
			code: 'ACCESS_DENIED',
			id: 'cda8f8ce-89a6-4f92-8055-33bbe0c1464d',
		},
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			password: {
				type: 'string',
				optional: false, nullable: false,
				minLength: 20,
				maxLength: 20,
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		userId: { type: 'string', format: 'misskey:id' },
	},
	required: ['userId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.meta)
		private serverSettings: MiMeta,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private roleService: RoleService,
		private moderationLogService: ModerationLogService,
		private emailService: EmailService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const user = await this.usersRepository.findOneBy({ id: ps.userId });

			if (user == null || user.host != null) {
				throw new ApiError(meta.errors.noSuchUser);
			}

			if (await this.roleService.isAdministrator(user) && me.id !== user.id) {
				throw new ApiError(meta.errors.accessDenied);
			}

			const passwd = secureRndstr(20);

			// Generate hash of password
			const hash = await bcrypt.hash(passwd, 10);

			const updated = await this.userProfilesRepository.manager.transaction(async manager => {
				const result = await manager.update(this.userProfilesRepository.target, user.id, {
					password: hash,
				}, { returning: ['userId', 'email', 'emailVerified', 'lang'] });
				await manager.delete(MiPasswordResetRequest, { userId: user.id });
				await this.moderationLogService.log(me, 'resetPassword', {
					userId: user.id,
					userUsername: user.username,
					userHost: user.host,
				}, manager);
				return result;
			});
			await this.emailService.notifyPasswordChanged(updated.raw[0], true);

			return {
				password: passwd,
			};
		});
	}
}
