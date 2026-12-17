/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { MiPasswordResetRequest } from '@/models/PasswordResetRequest.js';
import bcrypt from 'bcryptjs';
import { Inject, Injectable } from '@nestjs/common';
import { EmailService } from '@/core/EmailService.js';
import { ApiError } from '@/server/api/error.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { UserProfilesRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { UserAuthService } from '@/core/UserAuthService.js';

export const meta = {
	requireCredential: true,

	secure: true,
	limit: { duration: 15 * 60 * 1000, max: 10 },

	errors: {
		authenticationFailed: {
			message: 'Account verification failed. Check your credentials and try again.',
			code: 'AUTHENTICATION_FAILED',
			id: '30b658ae-1ba1-473e-b519-c7f21e571735',
		},
		accountChanged: {
			message: 'Account changed. Please try again.',
			code: 'ACCOUNT_CHANGED',
			id: '868d2575-7377-4473-b217-657e0030f17b',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		currentPassword: { type: 'string' },
		newPassword: { type: 'string', minLength: 1 },
		token: { type: 'string', nullable: true },
	},
	required: ['currentPassword', 'newPassword'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private userAuthService: UserAuthService,
		private emailService: EmailService,
	) {
		super(meta, paramDef, async (ps, me, _token, _file, _cleanup, _ip, headers) => {
			const token = ps.token;
			const profile = await this.userProfilesRepository.findOneByOrFail({ userId: me.id });

			if (profile.twoFactorEnabled) {
				if (token == null) {
					throw new ApiError(meta.errors.authenticationFailed);
				}

				try {
					await this.userAuthService.twoFactorAuthenticate(profile, token);
				} catch (_) {
					throw new ApiError(meta.errors.authenticationFailed);
				}
			}

			const passwordMatched = profile.password != null && await bcrypt.compare(ps.currentPassword, profile.password);

			if (!passwordMatched) {
				throw new ApiError(meta.errors.authenticationFailed);
			}

			// Generate hash of password
			const salt = await bcrypt.genSalt(8);
			const hash = await bcrypt.hash(ps.newPassword, salt);

			const updated = await this.userProfilesRepository.manager.transaction(async manager => {
				const result = await manager.update(this.userProfilesRepository.target, {
					userId: me.id, password: profile.password!,
				}, { password: hash }, { returning: ['userId', 'email', 'emailVerified', 'lang'] });
				if (result.affected !== 1) throw new ApiError(meta.errors.accountChanged);
				await manager.delete(MiPasswordResetRequest, { userId: me.id });
				return result;
			});
			await this.emailService.notifyPasswordChanged(updated.raw[0], false, headers?.['accept-language']);
		});
	}
}
