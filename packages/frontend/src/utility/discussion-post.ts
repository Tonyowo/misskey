/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { parseEpisode } from './watchlist.js';
import { i18n } from '@/i18n.js';

export function discussionLabel(tag: string) {
	const part = parseEpisode(tag);
	return part ? part.work + ' · ' + i18n.tsx._watchlist.episode({ n: part.number }) : tag;
}

export function discussionPost(tag: string, accountId: string, parent?: string, episode?: number) {
	return {
		initialCw: episode ? i18n.tsx._watchlist.episode({ n: episode }) + ' · ' + i18n.ts._portfolio.spoiler : undefined,
		initialHashtags: (parent ? '#' + parent + ' ' : '') + '#' + tag,
		localDraftKey: `topic:${encodeURIComponent(tag)}:${accountId}`,
	};
}
