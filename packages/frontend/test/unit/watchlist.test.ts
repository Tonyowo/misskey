/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { parseEpisode, readProgress, episodeTag, aheadOfProgress } from '@/utility/watchlist.js';

test('episode topics keep the work identifier and reject invalid episode numbers', () => {
	expect(parseEpisode(episodeTag('星海_季二', 12))).toEqual({ work: '星海_季二', number: 12 });
	for (const tag of ['星海_澪', '星海_ep0', '星海_ep01', '星海_ep10000']) expect(parseEpisode(tag)).toBeNull();
});

test('progress only folds unseen episodes for protected works and handles a pending sync', () => {
	const list = readProgress({ 星海: { watched: 3 }, 夏天: { watched: 0, protect: false }, bad: { watched: -1 } });
	expect(list.size).toBe(2);
	expect(aheadOfProgress(['星海_ep3', '夏天_ep4', '春天_ep12'], list)).toBe(false);
	expect(aheadOfProgress(['星海_ep4'], null)).toBe(true);
	expect(aheadOfProgress(['夏天_ep4', '星海_ep4'], list)).toBe(true);
});
