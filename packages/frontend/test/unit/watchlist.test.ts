/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { episodeCount, episodeInfo, parseEpisode, readProgress, episodeTag, aheadOfProgress } from '@/utility/watchlist.js';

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

test('separates episode selection, provider dates and confirmed releases', () => {
	const work = { category: 'anime', episodes: 0, total: 28, nextEpisodeDate: '', releaseDate: '', schedule: [],
		episodeGuide: [{ n: 3, title: '重逢', day: '2026-04-18' }] };
	expect(episodeCount(work)).toBe(28);
	expect(episodeCount({ ...work, total: 1 })).toBe(0);
	expect(episodeCount({ ...work, total: 0 })).toBe(3);
	expect(episodeCount({ ...work, category: 'game' })).toBe(0);
	expect(episodeInfo(work, 3, '2026-04-19')).toMatchObject({ state: 'episodePast', canMark: true });
	expect(episodeInfo(work, 3, '2026-04-15').canMark).toBe(false);
	expect(episodeInfo(work, 4, '2026-04-15').canMark).toBe(false);
	expect(episodeInfo(work, 4, '2026-04-19').state).toBe('episodeUnknown');
	expect(episodeInfo({ ...work, episodes: 3 }, 3, '2026-04-15').state).toBe('episodeConfirmed');
	expect(episodeInfo({ ...work, nextEpisodeDate: '2026-05-01' }, 4, '2026-04-19').canMark).toBe(false);
});
