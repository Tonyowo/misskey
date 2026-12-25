/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { alreadyKnown, approvedNewsDetail, newsNameKeys, newsTitle, uniqueNewsHit } from '@/misc/editorial-discovery.js';
import { admissionIssue, editionTags, promotionalTitle, repairFields } from '@/misc/work-quality.js';
import { workQuery } from '@/misc/work-query.js';
import { bangumiSchedule } from '@/misc/work-schedule.js';
import { classifySeason, discoveryFeed, editorialGames, feedCandidates, gameSuggestions, matchesWorkTerm, readWork, reviewedGame, trendingShows, trendingSeasons } from '@/misc/work-source.js';

describe('catalogue source normalization', () => {
	const movie = {
		type: 'Movie', title: '千と千尋の神隠し', display_title: '千与千寻', year: '2001',
		uuid: '5pbd4BxJ5TYmRhqDaWMYoD', rating: 9, cover_image_url: 'https://example.org/image',
	};

	test('holds mixed subjects, split chapters and seasons for review', () => {
		for (const text of ['《巨人》第三季', '《巨人》完结篇', '《巨人》2', '《巨人 S2》', '《巨人》Part 2', '《巨人》与《新作》', '《巨人 无限城篇》', '《巨人》前編', '《巨人》最終季', '《巨人》终章', '《巨人》无限城篇', '《巨人》下半']) {
			expect(newsTitle('anime', text)).toBeNull();
		}
		expect(alreadyKnown(new Set(newsNameKeys('巨人 第二季')), { title: '巨人' })).toBe(true);
		expect(newsTitle('game', '《星海》登陆 PS5')).toEqual({ title: '星海', category: 'game' });
		expect(alreadyKnown(new Set(['星海']), { title: 'Stellar', aliases: '星海' })).toBe(true);
	});

	test('requires a single exact source and complete consistent detail', () => {
		const title = newsTitle('movie', '电影《千与千寻》重映')!;
		const detail = { ...movie, cover_image_url: 'https://neodb.social/image', release_date: '2001-07-20', description: '简介'.repeat(32) };
		const hit = uniqueNewsHit('neodb', title, { data: [detail, detail] })!;
		expect(uniqueNewsHit('neodb', title, { data: [movie, { ...movie, uuid: 'a'.repeat(22) }] })).toBeNull();
		expect(approvedNewsDetail(title, hit, hit, detail)).toBe(true);
		for (const change of [{ year: 2020 }, { description: '暂无简介' }, { releaseDate: '' }, { cover: '' }, { sourceUrl: 'other' }, { aliases: '剧场版' }]) {
			expect(approvedNewsDetail(title, hit, { ...hit, ...change }, detail)).toBe(false);
		}
	});

	test('uses a unique localized alternate for films and games only', () => {
		const entry = { ...movie, title: '燕云十六声', display_title: '燕云十六声', type: 'Game',
			localized_title: [{ lang: 'zh-cn', text: '燕云十六声' }, { lang: 'en', text: 'Where Winds Meet' }] };
		expect(readWork('neodb', entry)?.aliases).toBe('Where Winds Meet');
		expect(readWork('neodb', { ...entry, title: '游戏2', display_title: '游戏2' })?.aliases).toBe('');
		expect(readWork('neodb', { ...entry, title: '作品 前篇', display_title: '作品 前篇' })?.aliases).toBe('');
		expect(readWork('neodb', { ...entry, type: 'TVSeason' })?.aliases).toBe('');
		expect(readWork('neodb', { ...entry, type: 'Movie', title: '原名' })?.aliases).toBe('原名');
		expect(readWork('neodb', { ...entry, localized_title: [...entry.localized_title, { lang: 'en', text: 'Ambiguous' }] })?.aliases).toBe('');
		expect(readWork('neodb', { ...entry, localized_title: [null, { lang: 'en', text: 'x'.repeat(121) }] })?.aliases).toBe('');
	});

	test('rotates reviewed games and rejects changed or incomplete detail', () => {
		const [sourceUrl, title] = [...editorialGames][0];
		expect(gameSuggestions(1)[0]).not.toBe(gameSuggestions(4)[0]);
		const item = readWork('neodb', { ...movie, type: 'Game', display_title: title, uuid: sourceUrl.split('/').pop(),
			cover_image_url: 'https://neodb.social/cover.jpg', release_date: '2001-01-01', description: 'A'.repeat(50) })!;
		expect(reviewedGame(item)).toBe(true);
		for (const change of [{ title: title + ' 2' }, { category: 'tv' }, { cover: '' }, { releaseDate: '' }, { description: '游戏' }]) {
			expect(reviewedGame({ ...item, ...change })).toBe(false);
		}
	});

	test('collects category credits without importing ratings or unbounded lists', () => {
		expect(readWork('neodb', { ...movie, area: ['JP'], duration: 125, director: ['宫崎骏'] })?.mediaInfo).toBe('地区：JP · 时长：125 · 导演：宫崎骏');
		expect(readWork('neodb', { ...movie, type: 'TVSeason', season_number: 2, actor: ['A', 'B'] })?.mediaInfo).toBe('季：2 · 主演：A、B');
		const item = { type: 2, nsfw: false, id: 1, name: 'test', infobox: [{ key: '动画制作', value: [{ v: 'Studio' }] }] };
		expect(readWork('bangumi', item)?.mediaInfo).toBe('制作：Studio');
		expect(readWork('bangumi', { ...item, type: 1, platform: '漫画', volumes: 4, eps: 38 })?.mediaInfo).toBe('卷数：4 · 话数：38');
		expect(readWork('neodb', { ...movie, actor: Array(50).fill('长'.repeat(500)), director: [{}] })?.mediaInfo.length).toBeLessThanOrEqual(320);
	});

	test('only imports exact calendar dates, independently of the year field', () => {
		expect(readWork('neodb', { ...movie, release_date: '2024-02-29' })?.releaseDate).toBe('2024-02-29');
		for (const date of ['2023-02-29', '2026', '2026-05', '2026-13-01', null]) {
			expect(readWork('neodb', { ...movie, release_date: date })?.releaseDate).toBe('');
		}
		expect(readWork('bangumi', { type: 2, nsfw: false, name: '星空', id: 1, date: '2026-05-01' })?.releaseDate).toBe('2026-05-01');
	});

	test('rotates feeds, deduplicates identities and accepts yearless summaries for detail validation', () => {
		const entry = { ...movie, cover_image_url: 'https://neodb.social/cover.jpg' };
		expect([0, 1, 2, 3, 4, 5].map(cursor => discoveryFeed('neodb', cursor).category)).toEqual(['film', 'game', 'tv', 'film', 'game', 'tv']);
		expect(feedCandidates('neodb', 0, [{ ...entry, year: undefined }, entry, movie, { ...entry, uuid: 'X'.repeat(22), sensitive: true }]))
			.toEqual(['https://neodb.social/movie/' + movie.uuid]);
		expect(feedCandidates('neodb', 1, [entry])).toEqual([]);
		expect(feedCandidates('neodb', 0, null)).toEqual([]);
		const anime = { id: 32, type: 2, name: '星空', date: '2020', nsfw: false,
			images: { large: 'https://example.org/cover', common: 'https://lain.bgm.tv/common.jpg' } };
		const boundary = Date.parse('2026-12-31T16:00:00Z');
		const annual = discoveryFeed('bangumi', 0, boundary - 1);
		expect(annual.url).toContain('&year=2026');
		expect(discoveryFeed('bangumi', 2, boundary).url).toContain('&year=2027');
		expect(discoveryFeed('bangumi', 1, boundary).url).not.toContain('year=');
		expect(feedCandidates('bangumi', 0, { data: [anime, { ...anime, id: 33, date: '2026-01-01' }] }, annual)).toEqual(['https://bgm.tv/subject/33']);
		expect(readWork('bangumi', anime)?.cover).toBe(anime.images.common);
		expect(feedCandidates('bangumi', 1, { data: [anime, { ...anime, nsfw: true }] })).toEqual(['https://bgm.tv/subject/32']);
	});

	test('resolves only public, matching series and rotates a bounded set of season ids', () => {
		const show = { type: 'TVShow', uuid: movie.uuid };
		const ids = ['A', 'B', 'C', 'D', 'E'].map(x => x.repeat(22));
		const data = ids.map(uuid => ({ ...show, uuid }));
		expect(trendingShows([...data, show], 2)).toEqual(ids.slice(0, 4));
		expect(trendingShows(data, 5)[0]).toBe(ids[4]);
		expect(trendingShows([{ ...show, sensitive: true }, movie, { ...show, uuid: '../' }], 4)).toEqual([]);
		const detail = { ...show, season_uuids: [...ids, '../../'] };
		expect(trendingSeasons(show.uuid, detail)).toEqual(ids.slice(-3).reverse().map(x => 'https://neodb.social/tv/season/' + x));
		expect(trendingSeasons(show.uuid, { ...detail, nsfw: true })).toEqual([]);
		expect(trendingSeasons(ids[0], detail)).toEqual([]);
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
		expect(readWork('bangumi', { ...book, platform: '小说' })).toMatchObject({ category: 'novel', mediaInfo: '作者：新海诚 · 话数：20', total: 0 });
		const album = readWork('bangumi', { ...row, type: 3, infobox: [{ key: '艺术家', value: [{ v: 'RADWIMPS' }] }] })!;
		expect(album).toMatchObject({ category: 'music', total: 0, tag: '你的名字_音乐' });
		expect(matchesWorkTerm('radwimps', album)).toBe(true);
	});

	test('keeps edition and release credits searchable without importing external ratings', () => {
		const item = { uuid: movie.uuid, title: '三体', type: 'Edition', author: ['刘慈欣'], publisher: ['重庆出版社'], isbn: '9787536692930', pub_year: 2008 };
		expect(readWork('neodb', item)).toMatchObject({ category: 'book', year: 2008, mediaInfo: '作者：刘慈欣 · 出版社：重庆出版社 · ISBN：9787536692930' });
		expect(readWork('neodb', { ...movie, type: 'Album', artist: ['周杰伦'] })).toMatchObject({ category: 'music', mediaInfo: '周杰伦' });
		expect(readWork('neodb', { ...movie, type: 'Game', platform: ['switch', 'wiiu'] })?.mediaInfo).toBe('平台：switch、wiiu');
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

	test('keeps bounded localized titles separate from the public calendar and excludes plot summaries', async () => {
		const result = await fetch([{ ...episode, name_cn: '  重逢  ', name: '再会' }, { ...episode, ep: 3, name: '山'.repeat(220) }]);
		expect(result.titles).toEqual({ 2: '重逢', 3: '山'.repeat(160) });
		expect(JSON.stringify(result)).not.toContain('spoilers');
		expect(result.dates[0]).toEqual({ n: 2, day: episode.airdate });
	});

	test('keeps confirmed dates beside Bangumi placeholders without inventing release days', async () => {
		const pending = { ...episode, ep: 3, airdate: '2099' };
		expect((await fetch([episode, pending])).dates).toEqual([{ n: 2, day: episode.airdate }]);
		expect((await fetch([pending])).dates).toEqual([]);
		const future = await fetch([episode, { ...pending, airdate: '2027', name_cn: 'Next season' }]);
		expect(future.dates).toEqual([{ n: 2, day: episode.airdate }]);
		expect(future.titles?.[3]).toBe('Next season');
		expect((await fetch([{ ...episode, airdate: '2008年8月1日' }])).dates).toEqual([{ n: 2, day: '2008-08-01' }]);
		expect((await fetch([{ ...episode, airdate: '2011-6-1' }])).dates).toEqual([{ n: 2, day: '2011-06-01' }]);
		await expect(fetch([{ ...episode, airdate: '2009年2月29日' }])).rejects.toThrow();
		await expect(fetch([episode, { ...pending, airdate: '2026-13-02' }])).rejects.toThrow();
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

describe('member work queries', () => {
	test('normalizes pasted titles and optional edition years', () => {
		expect(workQuery(' 《黑神话·悟空》 （２０２４） ')).toMatchObject({ words: ['黑神话', '悟空'], year: 2024 });
		expect(workQuery('《星际穿越》 2014')).toMatchObject({ title: '星际穿越', year: 2014 });
		expect(workQuery('仙剑：奇侠传・三').words).toEqual(['仙剑', '奇侠传', '三']);
		expect(workQuery('《１９８４》')).toMatchObject({ title: '1984', year: 0 });
		expect(workQuery('《Blade Runner 2049》')).toMatchObject({ title: 'blade runner 2049', year: 0 });
		expect(workQuery('《Blade Runner 2049》 (2017)')).toMatchObject({ title: 'blade runner 2049', year: 2017 });
		expect(workQuery('流浪地球 ２').words).toEqual(['流浪地球', '2']);
	});
	test('literal symbols, duplicate words and long queries stay bounded', () => {
		expect(workQuery('C++ Summer_100% C++').words).toEqual(['c++', 'summer_100%']);
		expect(workQuery('a b c d e f g').words).toEqual(['a b c d e f g']);
		expect(workQuery('《》').title).toBe('《》');
	});
});

describe('catalogue quality', () => {
	test('filters promo suffixes without hiding specials, editions or ordinary titles', () => {
		for (const title of ['黑神话：悟空 第十三个pv', '作品【ＰＶ２】', '剧名 预告片', 'Film Trailer']) expect(promotionalTitle(title)).toBe(true);
		for (const title of ['预告犯', '作品 特别篇', '游戏抢先版', 'PVZ', 'The Trailer Park']) expect(promotionalTitle(title)).toBe(false);
	});

	test('matches season spellings for review without collapsing sequels', () => {
		expect(editionTags('tv', '星海第二季')).toContain('星海第2季');
		expect(editionTags('anime', '星海season2')).not.toContain('星海');
		expect(editionTags('film', '星海第二季')).toEqual(['星海第二季']);
	});

	test('uses explicit genre and respects locked fields when filling gaps', () => {
		const raw = { type: 'TVSeason', uuid: 'G'.repeat(22), title: '星海', genre: ['動畫'], year: '', release_date: '2026-05-02' };
		const work = readWork('neodb', raw)!;
		expect(work).toMatchObject({ category: 'anime', year: 2026 });
		expect(repairFields({ ...work, lockedFields: ['cover', 'description'] })).toEqual(['total']);
		expect(admissionIssue({ ...work, category: 'tv', year: 0 })).toBe('emptySeason');
	});
});

describe('series metadata', () => {
	test('requires reciprocal links and never borrows the parent episode count or dates', () => {
		const season = { type: 'TVSeason', uuid: 'A'.repeat(22), parent_uuid: 'B'.repeat(22), title: '星海 特别篇', episode_count: 3 };
		const show = { type: 'TVShow', uuid: season.parent_uuid, genre: ['animation'], episode_count: 26, year: 1998, season_uuids: [season.uuid] };
		const item = readWork('neodb', season)!;
		expect(classifySeason(item, season, show)).toMatchObject({ category: 'anime', total: 3, year: 0 });
		for (const change of [{ sensitive: true }, { genre: ['reality'] }, { season_uuids: [] }, { uuid: season.uuid }]) {
			expect(classifySeason(item, season, { ...show, ...change })).toBeNull();
		}
	});

	test('ignores running counts and placeholders', () => {
		const subject = { type: 2, nsfw: false, id: 899, name_cn: '名侦探柯南', total_episodes: 1350 };
		expect(readWork('bangumi', subject)?.total).toBe(0);
		expect(readWork('bangumi', { ...subject, eps: 1230, infobox: [{ key: '话数', value: '*' }] })?.total).toBe(0);
	});
});
