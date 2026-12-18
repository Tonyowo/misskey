/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { MiUser } from '@/models/User.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { IdService } from '@/core/IdService.js';
import { MiHashtag } from '@/models/Hashtag.js';
import type { HashtagsRepository, MiMeta } from '@/models/_.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { bindThis } from '@/decorators.js';
import { FeaturedService } from '@/core/FeaturedService.js';
import { UtilityService } from '@/core/UtilityService.js';
import Logger from '../logger.js';

const chartInterval = 10 * 60 * 1000;

function chartKey(tag: string, timestamp: number) {
	const bucket = new Date(Math.floor(timestamp / chartInterval) * chartInterval);
	return `hashtagUsers:${tag}:${bucket.toISOString().slice(0, 16).replace(/[-T:]/g, '')}`;
}

const logger = new Logger('hashtag/create');

type AttachedOrMentioned = 'attached' | 'mentioned';
type UpdatingHashtagColumn = {
	totalUserIds: keyof MiHashtag & `${AttachedOrMentioned}UserIds`,
	totalUsersCount: keyof MiHashtag & `${AttachedOrMentioned}UsersCount`,
	localUserIds: keyof MiHashtag & `${AttachedOrMentioned}LocalUserIds`,
	localUsersCount: keyof MiHashtag & `${AttachedOrMentioned}LocalUsersCount`,
	remoteUserIds: keyof MiHashtag & `${AttachedOrMentioned}RemoteUserIds`,
	remoteUsersCount: keyof MiHashtag & `${AttachedOrMentioned}RemoteUsersCount`,
};

@Injectable()
export class HashtagService {
	constructor(
		@Inject(DI.db)
		private db: DataSource,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.redis)
		private redisClient: Redis.Redis, // TODO: 専用のRedisサーバーを設定できるようにする

		@Inject(DI.hashtagsRepository)
		private hashtagsRepository: HashtagsRepository,

		private userEntityService: UserEntityService,
		private featuredService: FeaturedService,
		private idService: IdService,
		private utilityService: UtilityService,
	) {
	}

	@bindThis
	public async updateHashtags(user: { id: MiUser['id']; host: MiUser['host']; }, tags: string[]) {
		for (const tag of tags) {
			await this.updateHashtag(user, tag);
		}
	}

	@bindThis
	public async updateUsertags(user: MiUser, tags: string[]) {
		for (const tag of tags) {
			await this.updateHashtag(user, tag, true, true);
		}

		for (const tag of user.tags.filter(x => !tags.includes(x))) {
			await this.updateHashtag(user, tag, true, false);
		}
	}

	@bindThis
	public async updateHashtag(user: { id: MiUser['id']; host: MiUser['host']; }, tag: string, isUserAttached = false, inc = true) {
		tag = normalizeTag(tag);

		if (!isUserAttached && inc && (this.meta.federation !== 'none' || user.host == null)) {
			await this.updateHashtagsRanking(tag, user.id);
		}

		const column: UpdatingHashtagColumn = isUserAttached ? {
			totalUserIds: 'attachedUserIds',
			totalUsersCount: 'attachedUsersCount',
			localUserIds: 'attachedLocalUserIds',
			localUsersCount: 'attachedLocalUsersCount',
			remoteUserIds: 'attachedRemoteUserIds',
			remoteUsersCount: 'attachedRemoteUsersCount',
		} : {
			totalUserIds: 'mentionedUserIds',
			totalUsersCount: 'mentionedUsersCount',
			localUserIds: 'mentionedLocalUserIds',
			localUsersCount: 'mentionedLocalUsersCount',
			remoteUserIds: 'mentionedRemoteUserIds',
			remoteUsersCount: 'mentionedRemoteUsersCount',
		};

		if (inc) {
			await this.#incrementHashTag(user, tag, column);
		} else {
			await this.#decrementHashTag(user, tag, column);
		}
	}

	async #incrementHashTag(
		user: { id: MiUser['id']; host: MiUser['host']; },
		tag: string,
		columns: UpdatingHashtagColumn,
	) {
		const isLocal = this.userEntityService.isLocalUser(user);
		const { totalUserIds, totalUsersCount } = columns;
		const localOrRemoteUserIds = isLocal ? columns.localUserIds : columns.remoteUserIds;
		const localOrRemoteUserCount = isLocal ? columns.localUsersCount : columns.remoteUsersCount;

		const runner = this.db.createQueryRunner('master');
		try {
			await runner.query(
				`INSERT into "hashtag"("id", "name", "${totalUserIds}", "${totalUsersCount}", "${localOrRemoteUserIds}",
				                       "${localOrRemoteUserCount}")
				 VALUES ($3, $1, ARRAY [$2], 1, ARRAY [$2], 1)
				 ON CONFLICT ("name")
					 DO UPDATE SET "${totalUserIds}"           = ${appendUserIdIfNotExists(totalUserIds)},
					               "${totalUsersCount}"        = ${incrementCountIfNotExists(totalUserIds, totalUsersCount)},
					               "${localOrRemoteUserIds}"   = ${appendUserIdIfNotExists(localOrRemoteUserIds)},
					               "${localOrRemoteUserCount}" = ${incrementCountIfNotExists(localOrRemoteUserIds, localOrRemoteUserCount)}`,
				[tag, user.id, this.idService.gen()],
			);
		} finally {
			await runner.release();
		}

		function appendUserIdIfNotExists(userIds: keyof MiHashtag & `${string}UserIds`): string {
			return `CASE WHEN NOT ("hashtag"."${userIds}" @> ARRAY[$2 ::varchar]) THEN array_append("hashtag"."${userIds}", $2) ELSE "hashtag"."${userIds}" END`;
		}

		function incrementCountIfNotExists(userIds: keyof MiHashtag & `${string}UserIds`, userCount: keyof MiHashtag & `${string}UsersCount`): string {
			return `CASE WHEN NOT ("hashtag"."${userIds}" @> ARRAY[$2 ::varchar]) THEN "hashtag"."${userCount}" + 1 ELSE "hashtag"."${userCount}" END`;
		}
	}

	async #decrementHashTag(
		user: { id: MiUser['id']; host: MiUser['host']; },
		tag: string,
		columns: UpdatingHashtagColumn,
	) {
		const isLocal = this.userEntityService.isLocalUser(user);
		const { totalUserIds, totalUsersCount } = columns;
		const localOrRemoteUserIds = isLocal ? columns.localUserIds : columns.remoteUserIds;
		const localOrRemoteUserCount = isLocal ? columns.localUsersCount : columns.remoteUsersCount;

		const runner = this.db.createQueryRunner('master');
		try {
			await runner.query(
				`UPDATE "hashtag"
				 SET "${totalUserIds}"           = array_remove("${totalUserIds}", $2),
				     "${totalUsersCount}"        = ${decrementIfExists(totalUserIds, totalUsersCount)},
				     "${localOrRemoteUserIds}"   = array_remove("${localOrRemoteUserIds}", $2),
				     "${localOrRemoteUserCount}" = ${decrementIfExists(localOrRemoteUserIds, localOrRemoteUserCount)}
				 WHERE "name" = $1`,
				[tag, user.id],
			);
		} finally {
			await runner.release();
		}

		function decrementIfExists(userIds: keyof MiHashtag & `${string}UserIds`, userCount: keyof MiHashtag & `${string}UsersCount`): string {
			return `CASE WHEN ("${userIds}" @> ARRAY[$2]) THEN "${userCount}" - 1 ELSE "${userCount}" END`;
		}
	}

	@bindThis
	public async updateHashtagsRanking(hashtag: string, userId: MiUser['id']): Promise<void> {
		const hiddenTags = this.meta.hiddenTags.map(t => normalizeTag(t));
		if (hiddenTags.includes(hashtag)) return;
		if (this.utilityService.isKeyWordIncluded(hashtag, this.meta.sensitiveWords)) return;

		const key = chartKey(hashtag, Date.now());
		const rankingKey = `hashtagUsers:${hashtag}`;
		// Every bucket counts its own participants. Only the ranking is deduplicated hourly.
		const result = await this.redisClient.pipeline()
			.sadd(rankingKey, userId)
			.expire(rankingKey, 3600, 'NX')
			.pfadd(key, userId)
			.expire(key, 3 * 86400, 'NX')
			.exec();
		if (result?.[0][1] === 1) await this.featuredService.updateHashtagsRanking(hashtag, 1);
	}

	@bindThis
	public async getChart(hashtag: string, range: number): Promise<number[]> {
		return (await this.getCharts([hashtag], range))[hashtag];
	}

	@bindThis
	public async getCharts(hashtags: string[], range: number): Promise<Record<string, number[]>> {
		const stats = await this.getTrends(hashtags, range);
		return Object.fromEntries(stats.map(({ tag, chart }) => [tag, chart]));
	}

	@bindThis
	public async getTrendingTags() {
		const local = this.meta.federation === 'none';
		const ranking = await this.featuredService.getHashtagsRanking(local ? 100 : 10);
		if (!local || !ranking.length) return ranking;
		// Ranking windows can still contain tags from before federation was disabled.
		const rows = await this.hashtagsRepository.createQueryBuilder('tag')
			.select('tag.name')
			.where('tag.name IN (:...ranking)', { ranking })
			.andWhere('tag.mentionedLocalUsersCount > 0')
			.getMany();
		const names = new Set(rows.map(row => row.name));
		return ranking.filter(name => names.has(name)).slice(0, 10);
	}

	@bindThis
	public async getTrends(hashtags: string[], range: number) {
		if (hashtags.length === 0) return [];
		const start = Date.now();
		const pipeline = this.redisClient.pipeline();
		for (const tag of hashtags) {
			const keys = Array.from({ length: range }, (_, i) => chartKey(tag, start - i * chartInterval));
			for (const key of keys) pipeline.pfcount(key);
			// PFCOUNT over the union avoids double counting people active in multiple buckets.
			if (keys.length) pipeline.pfcount(...keys);
		}

		const result = await pipeline.exec();
		if (result == null) throw new Error('Failed to read hashtag trends');
		const counts = result.map(([error, value]) => {
			if (error) throw error;
			return value as number;
		});
		return hashtags.map((tag, i) => {
			const offset = i * (range + 1);
			return { tag, chart: counts.slice(offset, offset + range), usersCount: counts[offset + range] ?? 0 };
		});
	}
}
