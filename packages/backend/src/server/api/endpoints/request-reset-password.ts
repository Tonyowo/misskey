/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { PasswordResetRequestsRepository, UserProfilesRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { IdService } from '@/core/IdService.js';
import type { Config } from '@/config.js';
import { DI } from '@/di-symbols.js';
import { EmailService } from '@/core/EmailService.js';
import { createPasswordResetEmail } from '@/core/email/EmailTemplates.js';
import { L_CHARS, secureRndstr } from '@/misc/secure-rndstr.js';
import { findVerifiedLocalEmailProfile, normalizeAccountEmail, resetLifetimeMs, resetTokenDigest } from '@/misc/account-email.js';

export const meta = {
	tags: ['reset password'],

	requireCredential: false,

	description: 'Request a users password to be reset.',

	limit: {
		duration: ms('1hour'),
		max: 3,
	},

	errors: {

	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		email: { type: 'string' },
	},
	required: ['email'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.passwordResetRequestsRepository)
		private passwordResetRequestsRepository: PasswordResetRequestsRepository,

		private idService: IdService,
		private emailService: EmailService,
	) {
		super(meta, paramDef, async (ps) => {
			const emailAddress = normalizeAccountEmail(ps.email);

			if (emailAddress === '') {
				return;
			}

			const profile = await findVerifiedLocalEmailProfile(this.userProfilesRepository, emailAddress);
			// Unknown and ambiguous addresses both return without disclosing account information.
			if (profile?.user == null || profile.email == null) return;
			const user = profile.user;

			const token = secureRndstr(64, { chars: L_CHARS });

			// Serialize issuance with credential changes. Do not invalidate a delivered link on a retry.
			const issued = await this.userProfilesRepository.manager.transaction(async manager => {
				const current = await manager.findOne(this.userProfilesRepository.target, {
					where: { userId: user.id },
					lock: { mode: 'pessimistic_write' },
				});
				if (!current?.emailVerified || current.email !== profile.email || current.password !== profile.password) return false;
				const requests = manager.getRepository(this.passwordResetRequestsRepository.target);
				const recent = await requests.find({
					where: { userId: user.id },
					select: { id: true },
					order: { id: 'DESC' },
					take: 3,
				});
				const ages = recent.map(row => Date.now() - this.idService.parse(row.id).date.getTime());
				if (ages[0] < 60000 || ages[2] < resetLifetimeMs) return false;
				await requests.insert({ id: this.idService.gen(), userId: user.id, token: resetTokenDigest(token) });
				return true;
			});
			if (!issued) return;

			const link = `${this.config.url}/reset-password/${token}`;
			const email = createPasswordResetEmail(link, user.username, await this.emailService.preferredLanguage(user.id, profile.lang));

			this.emailService.sendAccountEmail(profile.email.trim(), email);
		});
	}
}
