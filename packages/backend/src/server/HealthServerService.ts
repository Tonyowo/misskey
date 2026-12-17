/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { bindThis } from '@/decorators.js';
import { DI } from '@/di-symbols.js';
import { readyRef } from '@/boot/ready.js';
import type { SystemQueue } from '@/core/QueueModule.js';
import type { FastifyInstance, FastifyPluginOptions } from 'fastify';
import type { Meilisearch } from 'meilisearch';

@Injectable()
export class HealthServerService {
	constructor(
		@Inject(DI.redis)
		private redis: Redis.Redis,

		@Inject(DI.redisForPub)
		private redisForPub: Redis.Redis,

		@Inject(DI.redisForSub)
		private redisForSub: Redis.Redis,

		@Inject(DI.redisForTimelines)
		private redisForTimelines: Redis.Redis,

		@Inject(DI.redisForReactions)
		private redisForReactions: Redis.Redis,

		@Inject('queue:system')
		private systemQueue: SystemQueue,

		@Inject(DI.db)
		private db: DataSource,

		@Inject(DI.meilisearch)
		private meilisearch: Meilisearch | null,
	) {}

	// Coalesce simultaneous probes and bound the HTTP response during a stalled connection.
	private probe?: Promise<boolean>;

	private async check() {
		const clients = [this.redis, this.redisForPub, this.redisForSub, this.redisForTimelines, this.redisForReactions];
		if (!readyRef.value || clients.some(client => client.status !== 'ready')) return false;
		this.probe ??= Promise.all([
			...clients.map(client => client.ping()),
			this.systemQueue.getWaitingCount(),
			this.db.query('SELECT 1'),
			...(this.meilisearch ? [this.meilisearch.health()] : []),
		]).then(() => true, () => false).finally(() => {
			this.probe = undefined;
		});
		let timeout: NodeJS.Timeout | undefined;
		try {
			return await Promise.race([
				this.probe,
				new Promise<boolean>(resolve => {
					timeout = setTimeout(() => resolve(false), 2500);
				}),
			]) && readyRef.value;
		} finally {
			clearTimeout(timeout);
		}
	}

	@bindThis
	public createServer(fastify: FastifyInstance, options: FastifyPluginOptions, done: (err?: Error) => void) {
		fastify.get('/', async (request, reply) => {
			reply.code(await this.check() ? 200 : 503);
			reply.header('Cache-Control', 'no-store');
		});

		done();
	}
}
