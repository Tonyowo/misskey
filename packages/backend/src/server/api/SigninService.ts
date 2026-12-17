/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Misskey from 'misskey-js';
import { Between } from 'typeorm';
import type { Redis } from 'ioredis';
import type { Config } from '@/config.js';
import { deviceKey, deviceLifetime, getSigninDevice, signinHeaders } from './signin-device.js';
import { DI } from '@/di-symbols.js';
import type { SigninsRepository, UserProfilesRepository } from '@/models/_.js';
import { IdService } from '@/core/IdService.js';
import type { MiLocalUser } from '@/models/User.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { SigninEntityService } from '@/core/entities/SigninEntityService.js';
import { bindThis } from '@/decorators.js';
import { EmailService } from '@/core/EmailService.js';
import { createNewLoginEmail } from '@/core/email/EmailTemplates.js';
import { NotificationService } from '@/core/NotificationService.js';
import type { FastifyRequest, FastifyReply } from 'fastify';

@Injectable()
export class SigninService {
	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.redis)
		private redisClient: Redis,

		@Inject(DI.signinsRepository)
		private signinsRepository: SigninsRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private signinEntityService: SigninEntityService,
		private emailService: EmailService,
		private notificationService: NotificationService,
		private idService: IdService,
		private globalEventService: GlobalEventService,
	) {
	}

	@bindThis
	public signin(request: FastifyRequest, reply: FastifyReply, user: MiLocalUser, registration = false) {
		const device = getSigninDevice(request.headers, reply, this.config.scheme === 'https');
		setImmediate(async () => {
			this.notificationService.createNotification(user.id, 'login', {});

			const record = await this.signinsRepository.insertOne({
				id: this.idService.gen(),
				userId: user.id,
				ip: request.ip,
				headers: signinHeaders(request.headers),
				success: true,
			});

			this.globalEventService.publishMainStream(user.id, 'signin', await this.signinEntityService.pack(record));

			const profile = await this.userProfilesRepository.findOneBy({ userId: user.id, emailVerified: true });
			if (!profile?.email) return;

			const key = deviceKey(device, user.id, profile.email, profile.password, request.headers['user-agent'] ?? '');
			// Atomic first use across workers. A cache outage must not silence an alert.
			const first = await this.redisClient.set(key, '1', 'EX', deviceLifetime, 'NX').catch(() => 'unknown');
			if (registration) return;
			if (first != null) {
				this.emailService.sendAccountEmail(profile.email, createNewLoginEmail(false, await this.emailService.preferredLanguage(user.id, profile.lang)));
				return;
			}

			const recent = await this.signinsRepository.find({
				where: { userId: user.id, id: Between(this.idService.gen(Date.now() - 10 * 60 * 1000), record.id) },
				select: { id: true, success: true },
				order: { id: 'DESC' },
				take: 4,
			});
			const previous = recent.filter(row => row.id !== record.id);
			if (previous.length === 3 && previous.every(row => !row.success)) {
				this.emailService.sendAccountEmail(profile.email, createNewLoginEmail(true, await this.emailService.preferredLanguage(user.id, profile.lang)));
			}
		});

		reply.code(200);
		return {
			finished: true,
			id: user.id,
			i: user.token!,
		} satisfies Misskey.entities.SigninFlowResponse;
	}
}
