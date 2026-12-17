/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { normalizeAccountEmail } from '@/misc/account-email.js';
import ms from 'ms';
import { MiPasswordResetRequest } from '@/models/PasswordResetRequest.js';
import bcrypt from 'bcryptjs';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { MiMeta, UserProfilesRepository } from '@/models/_.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { EmailService } from '@/core/EmailService.js';
import type { Config } from '@/config.js';
import { DI } from '@/di-symbols.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { L_CHARS, secureRndstr } from '@/misc/secure-rndstr.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import { createEmailRemovedEmail, createEmailVerificationEmail } from '@/core/email/EmailTemplates.js';
import { ApiError } from '../../error.js';

export const meta = {
	requireCredential: true,

	secure: true,

	limit: {
		duration: ms('1hour'),
		max: 3,
	},

	errors: {
		incorrectPassword: {
			message: 'Incorrect password.',
			code: 'INCORRECT_PASSWORD',
			id: 'e54c1d7e-e7d6-4103-86b6-0a95069b4ad3',
		},

		unavailable: {
			message: 'Unavailable email address.',
			code: 'UNAVAILABLE',
			id: 'a2defefb-f220-8849-0af6-17f816099323',
		},

		emailRequired: {
			message: 'Email address is required.',
			code: 'EMAIL_REQUIRED',
			id: '324c7a88-59f2-492f-903f-89134f93e47e',
		},
	},

	res: {
		type: 'object',
		ref: 'MeDetailed',
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		password: { type: 'string' },
		email: { type: 'string', nullable: true },
		token: { type: 'string', nullable: true },
	},
	required: ['password'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private serverSettings: MiMeta,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private userEntityService: UserEntityService,
		private emailService: EmailService,
		private userAuthService: UserAuthService,
		private globalEventService: GlobalEventService,
	) {
		super(meta, paramDef, async (ps, me, _token, _file, _cleanup, _ip, headers) => {
			const emailAddress = ps.email == null ? null : normalizeAccountEmail(ps.email);
			const token = ps.token;
			const profile = await this.userProfilesRepository.findOneByOrFail({ userId: me.id });

			if (profile.twoFactorEnabled) {
				if (token == null) {
					throw new Error('authentication failed');
				}

				try {
					await this.userAuthService.twoFactorAuthenticate(profile, token);
				} catch (_) {
					throw new Error('authentication failed');
				}
			}

			const passwordMatched = await bcrypt.compare(ps.password, profile.password!);
			if (!passwordMatched) {
				throw new ApiError(meta.errors.incorrectPassword);
			}

			if (emailAddress != null) {
				const res = await this.emailService.validateEmailForAccount(emailAddress);
				if (!res.available) {
					throw new ApiError(meta.errors.unavailable);
				}
			} else if (this.serverSettings.emailRequiredForSignup) {
				throw new ApiError(meta.errors.emailRequired);
			}

			const code = emailAddress == null ? null : secureRndstr(16, { chars: L_CHARS });
			const previous = await this.userProfilesRepository.manager.transaction(async manager => {
				const profiles = manager.getRepository(this.userProfilesRepository.target);
				const current = await profiles.findOneOrFail({
					where: { userId: me.id },
					lock: { mode: 'pessimistic_write' },
				});
				if (current.password !== profile.password) throw new ApiError(meta.errors.incorrectPassword);
				await manager.delete(MiPasswordResetRequest, { userId: me.id });
				await profiles.update(me.id, {
					email: emailAddress,
					emailVerified: false,
					emailVerifyCode: code,
				});
				return current.emailVerified ? current.email : null;
			});
			if (previous && normalizeAccountEmail(previous) !== emailAddress) {
				this.emailService.sendAccountEmail(previous.trim(), createEmailRemovedEmail(await this.emailService.preferredLanguage(profile.userId, profile.lang ?? headers?.['accept-language'])));
			}

			const iObj = await this.userEntityService.pack(me.id, me, {
				schema: 'MeDetailed',
				includeSecrets: true,
			});

			// Publish meUpdated event
			this.globalEventService.publishMainStream(me.id, 'meUpdated', iObj);

			if (emailAddress != null) {
				const link = `${this.config.url}/verify-email/${code}`;
				const email = createEmailVerificationEmail(link, await this.emailService.preferredLanguage(profile.userId, profile.lang ?? headers?.['accept-language']));

				this.emailService.sendAccountEmail(emailAddress, email);
			}

			return iObj;
		});
	}
}
