/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { bangumiSchedule } from '@/misc/work-schedule.js';
import { matchesWorkTerm, readWork } from '@/misc/work-source.js';

describe('catalogue source normalization', () => {
	const movie = {
		type: 'Movie', title: '千と千尋の神隠し', display_title: '千与千寻', year: '2001',
		uuid: '5pbd4BxJ5TYmRhqDaWMYoD', rating: 9, cover_image_url: 'https://example.org/image',
	};

	test('only imports exact calendar dates, independently of the year field', () => {
		expect(readWork('neodb', { ...movie, release_date: '2024-02-29' })?.releaseDate).toBe('2024-02-29');
		for (const date of ['2023-02-29', '2026', '2026-05', '2026-13-01', null]) {
			expect(readWork('neodb', { ...movie, release_date: date })?.releaseDate).toBe('');
		}
		expect(readWork('bangumi', { type: 2, nsfw: false, name: '星空', id: 1, date: '2026-05-01' })?.releaseDate).toBe('2026-05-01');
	});

	test('filters unrelated recommendations and matches alternate names', () => {
		const item = readWork('neodb', movie)!;
		expect(matchesWorkTerm('千与千寻', item)).toBe(true);
		expect(matchesWorkTerm('千と千尋', item)).toBe(true);
		expect(matchesWorkTerm('！', item)).toBe(false);
		expect(matchesWorkTerm('千与千寻', { title: '伯爵与妖精', aliases: '' })).toBe(false);
		expect(item).toMatchObject({ year: 2001, category: 'film', cover: '', sourceUrl: 'https://neodb.social/movie/' + movie.uuid });
		expect(item).not.toHaveProperty('rating');
	});

	test('rejects invalid IDs, sensitive entries and unsupported types', () => {
		expect(readWork('neodb', { ...movie, uuid: '../test' })).toBeNull();
		expect(readWork('neodb', { ...movie, sensitive: true })).toBeNull();
		expect(readWork('neodb', { ...movie, type: 'TVShow' })).toBeNull();
		expect(readWork('bangumi', { type: 2, id: 1, name: 'test' })).toBeNull();
		expect(readWork('bangumi', { type: 2, id: 1, name: 'test', nsfw: true })).toBeNull();
	});

	test('only uses unambiguous provider references on anime seasons', () => {
		const season = { ...movie, type: 'TVSeason', genre: ['animation'] };
		const ref = { url: 'https://bangumi.tv/subject/123' };
		expect(readWork('neodb', { ...season, external_resources: [ref] })?.bangumiRef).toBe('https://bgm.tv/subject/123');
		expect(readWork('neodb', { ...season, external_resources: [ref, { url: 'https://bgm.tv/subject/456' }] })?.bangumiRef).toBeNull();
		expect(readWork('neodb', { ...season, external_resources: [{ url: 'https://example.org/subject/123' }] })?.bangumiRef).toBeNull();
		expect(readWork('neodb', { ...movie, external_resources: [ref] })?.bangumiRef).toBeNull();
	});

	test('separates series and albums without interpreting chapters or tracks as episodes', () => {
		const row = { nsfw: false, name_cn: '你的名字。', id: 1, eps: 20 };
		const book = { ...row, type: 1, infobox: [{ key: '作者', value: '新海诚' }] };
		expect(readWork('bangumi', book)).toBeNull();
		expect(readWork('bangumi', { ...book, platform: '漫画' })).toMatchObject({ category: 'manga', total: 0, tag: '你的名字_漫画' });
		expect(readWork('bangumi', { ...book, platform: '小说' })).toMatchObject({ category: 'novel', mediaInfo: '新海诚', total: 0 });
		const album = readWork('bangumi', { ...row, type: 3, infobox: [{ key: '艺术家', value: [{ v: 'RADWIMPS' }] }] })!;
		expect(album).toMatchObject({ category: 'music', total: 0, tag: '你的名字_音乐' });
		expect(matchesWorkTerm('radwimps', album)).toBe(true);
	});

	test('keeps edition and release credits searchable without importing external ratings', () => {
		const item = { uuid: movie.uuid, title: '三体', type: 'Edition', author: ['刘慈欣'], publisher: ['重庆出版社'], isbn: '9787536692930', pub_year: 2008 };
		expect(readWork('neodb', item)).toMatchObject({ category: 'book', year: 2008, mediaInfo: '刘慈欣 · 重庆出版社 · 9787536692930' });
		expect(readWork('neodb', { ...movie, type: 'Album', artist: ['周杰伦'] })).toMatchObject({ category: 'music', mediaInfo: '周杰伦' });
		expect(readWork('neodb', { ...movie, type: 'Game', platform: ['switch', 'wiiu'] })?.mediaInfo).toBe('switch、wiiu');
	});
});

describe('Bangumi episode calendar', () => {
	const episode = { type: 0, subject_id: 99, ep: 2, sort: 14, airdate: '2026-03-01', desc: 'spoilers' };
	const fetch = (data: unknown[]) => bangumiSchedule('99', async () => ({ total: data.length, offset: 0, data }));

	test('keeps only dated regular episodes and season-local numbers, without spoilers', async () => {
		const rows = [episode, episode, { ...episode, type: 1 }, { ...episode, ep: 2.5 }, { ...episode, ep: 3, airdate: '' },
			{ ...episode, ep: undefined, sort: 5 }];
		expect((await fetch(rows)).dates).toEqual([{ n: 2, day: episode.airdate }, { n: 5, day: episode.airdate }]);
		expect((await fetch([])).dates).toEqual([]);
	});

	test('rejects partial, conflicting and mismatched snapshots', async () => {
		await expect(fetch([{ ...episode, airdate: '2026-02-29' }])).rejects.toThrow();
		await expect(fetch([{ ...episode, ep: 0 }])).rejects.toThrow();
		await expect(fetch([{ ...episode, type: 1 }])).rejects.toThrow();
		await expect(fetch([{ ...episode, subject_id: 1 }])).rejects.toThrow();
		await expect(fetch([episode, { ...episode, airdate: '2026-03-02' }])).rejects.toThrow();
		await expect(bangumiSchedule('99', async () => ({ total: 4, offset: 0, data: [] }))).rejects.toThrow();
	});

	test('bounds requests for long titles', async () => {
		const offsets: number[] = [];
		const result = await bangumiSchedule('99', async url => {
			const offset = Number(new URL(url).searchParams.get('offset'));
			offsets.push(offset);
			return { offset, total: 700, data: Array.from({ length: 200 }, (_, i) => ({ ...episode, ep: i + offset + 1 })) };
		});
		expect(offsets).toEqual([0, 500]);
		expect(result.dates.at(-1)?.n).toBe(700);
	});
});
