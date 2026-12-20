/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PostAudience } from './post-audience.js';
import { i18n } from '@/i18n.js';

export function audienceLabel(value: PostAudience): string {
	if (value === 'friends') return i18n.ts._community.friendsAudience;
	if (value === 'self') return i18n.ts._community.selfAudience;
	return value === 'home' ? i18n.ts._community.publicHomeVisibility : i18n.ts._visibility[value];
}

export const audienceIcon = {
	public: 'ti-world',
	home: 'ti-home',
	followers: 'ti-users',
	friends: 'ti-user-heart',
	self: 'ti-lock',
	specified: 'ti-mail',
} as const;
