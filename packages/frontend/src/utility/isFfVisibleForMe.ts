/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'misskey-js';
import { $i } from '@/i.js';

export function isFollowingVisibleForMe(user: Misskey.entities.UserDetailed): boolean {
	if ($i && ($i.id === user.id || $i.isAdmin || $i.isModerator)) return true;

	return user.followingVisibility === 'public' || (user.followingVisibility === 'followers' && !!$i && user.isFollowing === true);
}
export function isFollowersVisibleForMe(user: Misskey.entities.UserDetailed): boolean {
	if ($i && ($i.id === user.id || $i.isAdmin || $i.isModerator)) return true;

	return user.followersVisibility === 'public' || (user.followersVisibility === 'followers' && !!$i && user.isFollowing === true);
}
