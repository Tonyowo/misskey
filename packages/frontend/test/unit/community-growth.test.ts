/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { categoryHash, categoryIcon, categoryTopics, findWork, validWorks, mergeCategories, starterCategories, starterWorks } from '@/utility/interest-directory.js';
import { topicMix, balanceRecommendations, canTune, hasHotSample, recentDiscussions, discoveryTopics, eventTopic, isCommunityEvent, rankPosts, reportStatus, seasonHighlights, startOfPeriod } from '@/utility/community-growth.js';

test('activity discussion uses the first real hashtag, not a URL fragment', () => {
	expect(eventTopic('https://example.org/#test ＃城市漫步＃ #出游')).toBe('城市漫步');
	expect(eventTopic('活动安排见 https://example.org/#test')).toBeNull();
	expect(eventTopic('#其他', 'album:夏日绘画接力')).toBe('夏日绘画接力');
	expect(eventTopic('没有指定话题')).toBeNull();
});

test('only public events use the participation view', () => {
	expect(isCommunityEvent({ title: '【活动】夏日征稿' })).toBe(true);
	expect(isCommunityEvent({ title: '【活动】夏日征稿', forYou: true })).toBe(false);
	expect(isCommunityEvent({ title: '【活动】【同人】插画' })).toBe(false);
	expect(isCommunityEvent({ title: '【活动】【同人】插画', eventTarget: 'album:插画' })).toBe(true);
	expect(isCommunityEvent({ title: '公告' })).toBe(false);
});

test('rolling windows are independent of local midnight', () => {
	const now = new Date(2026, 11, 14, 13, 0);
	expect(startOfPeriod(false, now)).toBe(now.getTime() - 86400000);
	expect(startOfPeriod(true, now)).toBe(now.getTime() - 7 * 86400000);
});

test('ranking excludes older posts and uses recency to break ties without changing the source list', () => {
	const items = [0, 1, 2, 3].map(i => ({
		createdAt: new Date(i * 1000).toISOString(),
		reactionCount: [50, 2, 1, 0][i], repliesCount: i === 2 ? 1 : 0, renoteCount: i === 3 ? 4 : 0,
	}));
	expect(rankPosts(items, 1000)).toEqual([items[3], items[2], items[1]]);
	expect(items[0].reactionCount).toBe(50);
});

test('report results distinguish unresolved reports and closed reports without a decision', () => {
	expect(reportStatus({ resolved: false, resolvedAs: null })).toBe('pending');
	expect(reportStatus({ resolved: true, resolvedAs: null })).toBe('resolved');
	expect(reportStatus({ resolved: true, resolvedAs: 'reject' })).toBe('rejected');
	expect(reportStatus({ resolved: true, resolvedAs: 'accept' })).toBe('accepted');
});

test('season cards collapse without named public picks', () => {
	const item = { id: '1', title: '【活动】【番剧】 ', text: '#剧透' };
	expect(seasonHighlights([]).cards).toEqual([]);
	expect(seasonHighlights([item, { ...item, title: '【活动】【游戏】秘密', forYou: true }])).toEqual({ cards: [], eventTitle: undefined });
});

test('season picks keep category order, one newest title, internal links and no bodies', () => {
	const result = seasonHighlights([
		{ id: '6', title: '【活动】 周末', text: '' },
		{ id: '5', title: '【活动】【游戏】游戏', text: 'https://example.org/channels/abc' },
		{ id: '4', title: '【活动】【同人】画室', text: '/channels/abc123\r\n#别的' },
		{ id: '3', title: '【活动】【番剧】 新番', text: '剧情 ＃星河＃' },
		{ id: '2', title: '【活动】【番剧】旧番', text: '#旧番' },
	]);
	expect(result.eventTitle).toBe('周末');
	expect(result.cards.map(({ title, to }) => [title, to])).toEqual([
		['新番', '/tags/' + encodeURIComponent('星河')],
		['画室', '/announcements/4'],
		['游戏', '/announcements/5'],
	]);
	expect(JSON.stringify(result)).not.toContain('剧情');
});

test('recommendations balance a crowded first screen without dropping older candidates', () => {
	const notes = [...'aaaaaabbbcccdddeee'].map((userId, id) => ({ userId, id }));
	const result = balanceRecommendations(notes);
	expect(result.slice(0, 10).map(note => note.userId).join('')).toBe('abcdeabcde');
	expect(result.map(n => n.id).sort((a, b) => a - b)).toEqual(notes.map(n => n.id));
	expect(balanceRecommendations(notes.slice(0, 5))).toEqual(notes.slice(0, 5));
});

test('discovery groups all named public picks by interest, retaining only their first real tag', () => {
	const groups = discoveryTopics([
		{ id: '1', title: '【活动】【番剧】周末', text: '＃星海旅人＃ #剧透' },
		{ id: '2', title: '【活动】【番剧】同好', text: '#星海旅人' },
		{ id: '3', title: '【活动】【番剧】放映会', text: '#海边电车' },
		{ id: '4', title: '【活动】【游戏】开黑', text: '#Stardew' },
		{ id: '5', title: '【活动】【同人】个人', text: '#秘密', forYou: true },
		{ id: '6', title: '【活动】【同人】 ', text: '#空白' },
		{ id: '7', title: '【活动】普通活动', text: '#周末' },
	]);
	expect(groups.anime).toEqual(['星海旅人', '海边电车', ...discoveryTopics([]).anime]);
	expect(groups.game).toEqual(['stardew', ...discoveryTopics([]).game]);
	expect(groups.art).toEqual(discoveryTopics([]).art);
	expect(discoveryTopics([])).toEqual({ anime: [], art: [], game: [] });
});

test('film discovery includes configured works and matching trending tags without including sibling discussions', () => {
	const rows = starterCategories();
	const film = rows.find(row => row.id === 'film')!;
	const screen = rows.find(row => row.id === 'screen')!;
	film.topics.push('星际穿越');
	film.keywords.push('电影节');
	const tags = categoryTopics(rows, film, {}, ['上海电影节', '动画']);
	expect(tags).toEqual(expect.arrayContaining(['星际穿越', '上海电影节', '电影']));
	expect(tags).not.toContain('动画');
	expect(tags).not.toContain('电视剧');
	expect(categoryTopics(rows, screen, {}, [])).toEqual(expect.arrayContaining(['星际穿越', '电视剧', '纪录片']));
	expect(categoryHash(film.id)).toBe('interest-film');
	expect(categoryHash('art')).toBe('art');
});

test('merging roots preserves children, combines tags, and cannot merge a child into its parent', () => {
	const rows = starterCategories();
	const screen = rows.find(row => row.id === 'screen')!;
	const film = rows.find(row => row.id === 'film')!;
	const anime = rows.find(row => row.id === 'anime')!;
	expect(mergeCategories(rows, film, screen)).toBe(rows);
	const merged = mergeCategories(rows, screen, anime);
	expect(merged.some(row => row.id === 'screen')).toBe(false);
	expect(merged.find(row => row.id === 'film')?.parent).toBe('anime');
	expect(merged.find(row => row.id === 'anime')?.topics).toContain('影视');
	expect(film.parent).toBe('screen');
});

test('unsupported category icons fall back to the built-in category glyph', () => {
	expect(categoryIcon('not-available')).toBe('ti ti-category');
	expect(categoryIcon('microphone')).toBe('ti ti-microphone');
});

test('work and character topics stay scoped across categories and merges', () => {
	const rows = starterCategories();
	const film = rows.find(row => row.id === 'film')!;
	const tv = rows.find(row => row.id === 'tv')!;
	film.works = [{ tag: '星海', characters: ['小满', 'Mio'], description: '' }];
	tv.works = [{ tag: '雪夜', characters: ['小满'], description: '' }];
	expect(validWorks(rows)).toBe(true);
	expect(findWork(rows, '星海_mio')?.character).toBe('Mio');
	expect(findWork(rows, '雪夜_小满')?.work.tag).toBe('雪夜');
	expect(findWork(rows, '小满')).toBeUndefined();
	expect(categoryTopics(rows, film, {}, [])).toContain('星海_小满');
	expect(findWork(mergeCategories(rows, film, tv), '星海')?.category.id).toBe('tv');
	tv.works[0].tag = '星海_ＭＩＯ';
	expect(validWorks(rows)).toBe(false);
});

test('explicit event destinations override both legacy channels and unrelated hashtags', () => {
	const card = { title: '【活动】【番剧】第六话', id: 'id', text: '/channels/old\n#art #other' };
	const episode = { ...card, eventTarget: 'episode:summer_ep6' };
	expect(seasonHighlights([episode]).cards[0].to).toBe('/tags/summer_ep6');
	expect(discoveryTopics([episode]).anime).toEqual(['summer_ep6']);
	expect(seasonHighlights([{ ...card, eventTarget: 'channel:AZ01' }]).cards[0].to).toBe('/announcements/id');
	expect(seasonHighlights([{ ...card, eventTarget: 'album:summer' }]).cards[0].to).toBe('/announcements/id');
	expect(seasonHighlights([{ ...card, eventTarget: 'unavailable' }]).cards[0].to).toBe('/announcements/id');
	for (const category of ['影视', '绘画']) {
		expect(isCommunityEvent({ title: '【活动】【' + category + '】夏日' })).toBe(true);
	}
});

test('gated posts keep visible counts and reaction credit without a reply bonus', () => {
	const gated = { hasReplyVisibleContent: true, repliesCount: 99, reactionCount: 1, renoteCount: 1, createdAt: new Date().toISOString() };
	const ordinary = { ...gated, hasReplyVisibleContent: false, repliesCount: 1 };
	const quiet = { ...ordinary, reactionCount: 0, renoteCount: 0 };
	expect(rankPosts([gated, quiet, ordinary], 0)).toEqual([ordinary, gated, quiet]);
	expect(gated.repliesCount).toBe(99);
});

test('hot topics sample before scoring, deduplicate and ignore replies on gated posts', () => {
	const items = Array.from({ length: 51 }, (_, i) => ({
		id: String(i), createdAt: new Date(i).toISOString(), reactionCount: i === 0 ? 500 : 0,
		repliesCount: 30, hasReplyVisibleContent: true, renoteCount: 0,
	}));
	const sample = recentDiscussions([...items, items[1]], 0, 50);
	expect(sample).toHaveLength(50);
	expect(sample.at(-1)?.id).toBe('1');
	expect(hasHotSample(sample)).toBe(false);
	expect(hasHotSample([])).toBe(false);
	expect(hasHotSample(items.slice(0, 4))).toBe(false);
	expect(hasHotSample(items)).toBe(true);
	expect(recentDiscussions(items, 20, 21)).toEqual([items[21], items[20]]);
});

test('each batch balances across the cursor and opt-in interests never remove exploration posts', () => {
	const notes = Array.from({ length: 60 }, (_, i) => ({
		id: String(i), userId: String(Math.floor(i / 6) % 5), tags: i === 18 ? ['COS'] : [],
	}));
	const page = notes.slice(0, 30);
	expect(canTune(page.slice(0, 19), ['cos'])).toBe(false);
	expect(canTune(page, [])).toBe(false);
	expect(canTune(page, ['cos'])).toBe(true);
	const tuned = balanceRecommendations(page, [], ['cos'], new Set(['0']));
	expect(tuned[0].id).toBe('18');
	expect(tuned.indexOf(notes[0])).toBeGreaterThan(tuned.indexOf(notes[1]));
	const second = balanceRecommendations(notes.slice(30), tuned);
	expect(second[0].userId).not.toBe(tuned.at(-1)?.userId);
	expect(new Set(second.slice(0, 10).map(n => n.userId)).size).toBe(5);
	expect(new Set([...tuned, ...second])).toEqual(new Set(notes));
});

test('topic picks lead with interests, deduplicate overlapping posts and exclude hidden co-tags', () => {
	const first = { id: 'a', userId: 'one', tags: ['music'] };
	const second = { id: 'b', userId: 'two', tags: ['film'] };
	const hidden = { id: 'c', userId: 'three', tags: ['film', 'Game'] };
	expect(topicMix([first, hidden], [first, second, hidden], ['game'])).toEqual([first, second]);
	expect(topicMix([], [second], [])).toEqual([second]);
});

test('empty category configuration still finds its namesake topic', () => {
	const music = { ...starterCategories()[0], name: '音乐', topics: [], keywords: [] };
	expect(categoryTopics([music], music, {}, ['动漫音乐', '电影'])).toEqual(['动漫音乐', '音乐']);
});

test('starter works mix categories and keep only the first choice for a shared topic', () => {
	const shelf = (...tags: string[]) => tags.map(tag => ({ title: tag, tag, cover: '' }));
	const items = starterWorks([shelf('电影A', '电影B'), shelf('剧集'), shelf('动漫', '电影a'), shelf('游戏', 'bad tag')]);
	expect(items.map(work => work.tag)).toEqual(['电影a', '剧集', '动漫', '游戏', '电影b']);
	expect(items[0].title).toBe('电影A');
	expect(starterWorks([])).toEqual([]);
});
