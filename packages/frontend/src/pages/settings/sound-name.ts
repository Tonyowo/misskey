/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SoundType } from '@/utility/sound.js';
import { i18n } from '@/i18n.js';

export function getSoundTypeName(f: SoundType): string {
	switch (f) {
		case 'syuilo/n-aec':
			return i18n.ts._communityPreferences.chimeTone;
		case 'syuilo/n-cea-4va':
			return i18n.ts._communityPreferences.triadTone;
		case 'syuilo/bubble2':
			return i18n.ts._communityPreferences.bubbleTone;
		case 'syuilo/waon':
			return i18n.ts._communityPreferences.chord;
		case 'syuilo/n-ea':
			return i18n.ts._communityPreferences.pair;
		case null:
			return i18n.ts.none;
		case '_driveFile_':
			return i18n.ts._mediaManager.custom;
		default:
			return f.replace(/^syuilo\//, '').replaceAll('-', ' ');
	}
}
