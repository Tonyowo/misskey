/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { editorialTitle, editorialWorkSearch, exactEditorialWork, notePreviewCards, workPath } from '@/utility/work-path.js';

test('only local work links with valid routes become cards', () => {
	const origin = 'https://example.test';
	const id = '00000000-1234-5678-9000-000000000000';
	const path = '/works/' + id;
	for (const suffix of ['', '?review=alice', '?review=' + id + '&reply=' + id]) {
		expect(workPath(origin + path + suffix, origin)).toBe(path + suffix);
	}
	for (const link of [origin + '.invalid' + path, origin + '@other.test' + path, origin + path + '/edit', origin + '/works/no', origin + path + '?redirect=x']) {
		expect(workPath(link, origin)).toBe('');
	}
});

test('news reserves the last preview for the first exact work without displacing the lead source', () => {
	const sources = ['lead', 'trailer', 'third'].map(link => ({ link, path: '' }));
	const work = { link: 'work', path: '/works/00000000-1234-5678-9000-000000000000' };
	const cards = [...sources, work, { ...work, link: 'second' }];
	expect(notePreviewCards(cards, true)).toEqual([sources[0], sources[1], work]);
	expect(notePreviewCards(cards, false)).toEqual(sources);
	expect(notePreviewCards([sources[0], work, ...sources.slice(1)], true)).toEqual([sources[0], work, sources[1]]);
	expect(notePreviewCards(sources, true)).toEqual(sources);
	expect(cards).toHaveLength(5);
});

test('a search hint restores title spacing and preserves a specific season or part', () => {
	for (const [topic, text, title] of [
		['chillrepairshop', '《Chill Repair Shop》登陆移动端', 'Chill Repair Shop'],
		['进击的巨人', '《进击的巨人》最终季 完结篇 后篇', '进击的巨人最终季 完结篇 后篇'],
		['攻壳机动队第二季', '《攻壳机动队》第三季和第二季', '攻壳机动队第二季'],
		['examplepart2', '《Example》 Part 2 开播', 'Example Part 2'],
		['黎明', '《黎明》第二季', '黎明第二季'],
		['sunmoon', '配乐《光》与电影《Sun & Moon》', 'Sun & Moon'],
	]) {
		expect(editorialWorkSearch(topic, text)).toBe('/works?q=' + encodeURIComponent(title));
	}
});

test('ignore ambiguous topics, unavailable titles and already-linked news', () => {
	expect(editorialWorkSearch(null, '《作品》')).toBeNull();
	expect(editorialWorkSearch('2026', '年末总结')).toBeNull();
	expect(editorialWorkSearch('作品', '《作品》 https://example.test/works/00000000-1234-5678-9000-000000000000', 'https://example.test')).toBeNull();
});

test('only unique same-medium exact titles resolve after a catalogue sync', () => {
	const query = editorialTitle('game', '今天发售《Lunar Legend》！ #游戏资讯')!;
	const text = 'Example Studio 开发的《Lunar Legend》';
	const work = { title: 'Lunar Legend', category: 'action', parent: 'game', mediaInfo: '开发：Example Studio', aliases: '' };
	expect(query).toEqual({ category: 'game', query: work.title });
	expect(exactEditorialWork(query, [work], text)).toEqual(work);
	expect(exactEditorialWork(query, [work, work], text)).toBeUndefined();
	expect(exactEditorialWork(query, [{ ...work, title: 'Lunar Legend II' }], text)).toBeUndefined();
	expect(exactEditorialWork(query, [{ ...work, category: 'film' }], text)).toBeUndefined();
	expect(exactEditorialWork(query, [work], '射击游戏《Lunar Legend》在 Steam 发售 #LunarLegend')).toBeUndefined();
	expect(exactEditorialWork(query, [{ ...work, aliases: 'Lunar Legend' }], '《Lunar Legend》')).toBeUndefined();
	expect(exactEditorialWork(query, [{ ...work, aliases: '月之传说' }], '《Lunar Legend》（月之传说）')).toBeTruthy();
	expect(editorialTitle('movie', '电视剧《漫长的季节》首播')?.category).toBe('tv');
	expect(editorialTitle('alice', '《Lunar Legend》')).toBeNull();
});

test('do not infer series, seasons, episodes, adaptations, multi-title or split-part news', () => {
	for (const suffix of ['最终季', ' 第 2 季', '第二季度', '第三集', '（后篇）', '完結編', '第2部', ' Part 2', 'Part2', '第2クール', 'S2', ' 预告 #进击的巨人第二季', ' 预告 #进击的巨人S2', ' Ⅱ', '剧场版', '动画化', '联动', '和《另一部》']) {
		expect(editorialTitle('anime', '《进击的巨人》' + suffix)).toBeNull();
	}
});
