/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { In } from 'typeorm';
import { resetLifetimeMs, resetTokenDigest } from '@/misc/account-email.js';
import { ApiError } from '@/server/api/error.js';
import bcrypt from 'bcryptjs';
import { Inject, Injectable } from '@nestjs/common';
import type { UserProfilesRepository, PasswordResetRequestsRepository } from '@/models/_.js';
import { EmailService } from '@/core/EmailService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { IdService } from '@/core/IdService.js';

export const meta = {
	tags: ['reset password'],

	requireCredential: false,

	description: 'Complete the password reset that was previously requested.',

	limit: { duration: 15 * 60 * 1000, max: 30 },

	errors: {
		invalidRequest: {
			message: 'This password reset link is invalid or expired.',
			code: 'INVALID_RESET_REQUEST',
			id: '5574d845-57c6-4a15-a2e7-8f391ba60068',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		token: { type: 'string', pattern: '^[a-z0-9]{64}$', maxLength: 64 },
		password: { type: 'string', minLength: 1 },
	},
	required: ['token', 'password'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.passwordResetRequestsRepository)
		private passwordResetRequestsRepository: PasswordResetRequestsRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private idService: IdService,
		private emailService: EmailService,
	) {
		super(meta, paramDef, async (ps, _me, _token, _file, _cleanup, _ip, headers) => {
			// Also accept links mailed by the preceding release until their normal expiry.
			const req = await this.passwordResetRequestsRepository.findOneBy({
				token: In([resetTokenDigest(ps.token), ps.token]),
			});
			const invalid = () => new ApiError(meta.errors.invalidRequest);
			if (!req) throw invalid();
			const expires = this.idService.parse(req.id).date.getTime() + resetLifetimeMs;
			if (Date.now() >= expires) throw invalid();

			const hash = await bcrypt.hash(ps.password, 10);
			const updated = await this.userProfilesRepository.manager.transaction(async manager => {
				const current = await manager.findOne(this.userProfilesRepository.target, {
					where: { userId: req.userId },
					lock: { mode: 'pessimistic_write' },
				});
				if (!current?.emailVerified || !current.email || Date.now() >= expires) throw invalid();
				const requests = manager.getRepository(this.passwordResetRequestsRepository.target);
				if (!await requests.existsBy({ id: req.id, userId: req.userId, token: req.token })) throw invalid();
				await requests.delete({ userId: req.userId });
				return manager.update(this.userProfilesRepository.target, req.userId, {
					password: hash,
				}, { returning: ['userId', 'email', 'emailVerified', 'lang'] });
			});
			await this.emailService.notifyPasswordChanged(updated.raw[0], false, headers?.['accept-language']);
		});
	}
}
