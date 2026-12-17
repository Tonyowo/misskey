/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { UserProfilesRepository } from '@/models/_.js';
import { MiUser } from '@/models/User.js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { NotificationService } from '@/core/NotificationService.js';
import { MiUserProfile, ACHIEVEMENT_TYPES } from '@/models/UserProfile.js';

@Injectable()
export class AchievementService {
	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private notificationService: NotificationService,
	) {
	}

	@bindThis
	public async create(
		userId: MiUser['id'],
		type: typeof ACHIEVEMENT_TYPES[number],
	): Promise<boolean> {
		if (!ACHIEVEMENT_TYPES.includes(type)) return false;

		const result = await this.userProfilesRepository.manager.transaction(async manager => {
			const profile = await manager.findOneOrFail(MiUserProfile, {
				where: { userId }, lock: { mode: 'pessimistic_write' },
				select: { userId: true, achievements: true, loggedInDates: true },
			});
			if (profile.achievements.some(a => a.name === type)) return 'owned';
			const target = /^(notes|followers|following|login|collectAchievements)([0-9]+)$/.exec(type);
			if (target) {
				const metric = target[1];
				let count: number;
				if (metric === 'login') count = profile.loggedInDates.length;
				else if (metric === 'collectAchievements') count = profile.achievements.length;
				else {
					const user = await manager.findOneByOrFail(MiUser, { id: userId });
					count = metric === 'notes' ? user.notesCount : metric === 'followers' ? user.followersCount : user.followingCount;
				}
				if (count < Number(target[2])) return 'ineligible';
			}
			await manager.update(MiUserProfile, userId, {
				achievements: [...profile.achievements, { name: type, unlockedAt: Date.now() }],
			});
			return 'earned';
		});
		if (result === 'earned') {
			this.notificationService.createNotification(userId, 'achievementEarned', { achievement: type });
		}
		return result !== 'ineligible';
	}
}
