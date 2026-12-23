/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import type { entities } from 'misskey-js';
import { topicName, topicNames } from './community-topics.js';

export type Category = NonNullable<entities.MetaDetailed['interestCategories']>[number];

export type Work = NonNullable<Category['works']>[number];

export function workTags(work: Work) {
	// The admin endpoint validates these as complete MFM hashtags before saving.
	return [work.tag, ...work.characters.map(name => work.tag + '_' + name)].map(tag => tag.normalize('NFKC').toLowerCase());
}

export function findWork(rows: Category[], tag: string | null) {
	if (!tag) return;
	for (const category of rows) {
		for (const work of category.works ?? []) {
			const tags = workTags(work);
			const index = tags.indexOf(tag);
			if (index >= 0) return { category, work, tags, character: work.characters[index - 1] };
		}
	}
	return undefined;
}

export function discussionWorks(rows: Category[], tags: string[]) {
	const categories = catalogueCategories(rows);
	const category = tags.map(tag => findWork(categories, tag)?.category).find(Boolean)
		?? categories.find(row => tags.includes(topicName(row.name) ?? ''));
	return (category?.works ?? []).filter(work => work.cover && !tags.includes(topicName(work.tag) ?? '')).slice(0, 3);
}

export function validWorks(rows: Category[]) {
	const seen = new Set<string>();
	return rows.every(row => (row.works?.length ?? 0) <= 12 && row.works?.every(work => {
		if (work.characters.length > 12 || work.characters.some(name => !name || [...name].length > 40)) return false;
		return [work.tag, ...work.characters.map(name => work.tag + '_' + name)].every(raw => {
			const tag = topicName(raw);
			if (!tag || tag !== raw.normalize('NFKC').toLowerCase() || seen.has(tag)) return false;
			seen.add(tag);
			return true;
		});
	}) !== false);
}

// Starter community data. Localize labels while keeping the shared community hashtags searchable.
export function starterCategories(): Category[] {
	const rows: Category[] = [];

	function add(id: string, name: string, icon: `ti-${string}`, tags: string, parent = '') {
		rows.push({
			id, name, icon: icon.slice(3), parent, cover: '', topics: topicNames(tags.split(' ')), keywords: [],
			hidden: false, featured: ['anime', 'game', 'screen', 'creation'].includes(id), home: false,
		});
	}

	add('anime', i18n.ts._starterInterest.anime, 'ti-movie', '动漫 番剧讨论 动画');
	add('season', i18n.ts._starterInterest.season, 'ti-calendar', '新番 新番讨论 追番', 'anime');
	add('cn', i18n.ts._starterInterest.cn, 'ti-brush', '国漫 国产动画', 'anime');
	add('jp', i18n.ts._starterInterest.jp, 'ti-sparkles', '日漫 日本动画', 'anime');
	add('animated', i18n.ts._starterInterest.animated, 'ti-movie', '动画电影 剧场版', 'anime');
	add('game', i18n.ts._starterInterest.game, 'ti-device-gamepad', '游戏 游戏安利 游戏攻略 游戏联机');
	add('mobile', i18n.ts._starterInterest.mobile, 'ti-device-mobile', '手游 手机游戏', 'game');
	add('console', i18n.ts._starterInterest.console, 'ti-device-gamepad', '主机游戏 主机 单机游戏', 'game');
	add('indie', i18n.ts._starterInterest.indie, 'ti-puzzle', '独立游戏', 'game');
	add('esports', i18n.ts._starterInterest.esports, 'ti-trophy', '电竞 电子竞技', 'game');
	add('screen', i18n.ts._starterInterest.screen, 'ti-video', '影视 影视讨论');
	add('film', i18n.ts._starterInterest.film, 'ti-movie', '电影 影评 新片推荐 动画电影 科幻电影', 'screen');
	add('tv', i18n.ts._starterInterest.tv, 'ti-device-tv', '电视剧 追剧 日剧 韩剧 美剧 国产剧', 'screen');
	add('toku', i18n.ts._starterInterest.toku, 'ti-mask', '特摄 假面骑士 奥特曼', 'screen');
	add('documentary', i18n.ts._starterInterest.documentary, 'ti-video', '纪录片', 'screen');
	add('creation', i18n.ts._starterInterest.creation, 'ti-palette', '创作 原创作品 OC');
	add('drawing', i18n.ts._starterInterest.drawing, 'ti-brush', '绘画 插画 原创绘画 原创插画 手绘 板绘', 'creation');
	add('art', i18n.ts._starterInterest.art, 'ti-heart', '同人 同人作品 同人创作 同人绘画 同人图 同人文', 'creation');
	add('cos', i18n.ts._starterInterest.cos, 'ti-camera', 'COS Cosplay 返图 妆造', 'creation');
	add('manga', i18n.ts._starterInterest.manga, 'ti-books', '漫画 条漫 原创漫画');
	add('novel', i18n.ts._starterInterest.novel, 'ti-book', '小说 轻小说 网络小说 同人小说');
	add('book', i18n.ts._starterInterest.book, 'ti-books', '图书 阅读 读书笔记');
	add('music', i18n.ts._starterInterest.music, 'ti-music', '音乐 动漫音乐 翻唱 VOCALOID');
	add('virtual', i18n.ts._starterInterest.virtual, 'ti-microphone', '虚拟主播 VTuber 虚拟偶像 虚拟歌姬');
	add('goods', i18n.ts._starterInterest.goods, 'ti-gift', '周边 谷子 手办 模型 高达 收藏');
	add('photo', i18n.ts._starterInterest.photo, 'ti-camera', '摄影 人像 风光摄影 胶片');
	add('fashion', i18n.ts._starterInterest.fashion, 'ti-shirt', '穿搭 汉服 JK Lolita');
	add('tech', i18n.ts._starterInterest.tech, 'ti-device-desktop', '数码 科技 装机 编程 AI');
	add('life', i18n.ts._starterInterest.life, 'ti-coffee', '日常 美食 旅行 宠物 校园');
	add('talk', i18n.ts._starterInterest.talk, 'ti-messages', '闲聊 找同好 扩列 吐槽 树洞');
	add('meet', i18n.ts._starterInterest.meet, 'ti-calendar', '活动 漫展 同人展 演唱会');
	return rows;
}

// Keep the complete ti-* names above so the production icon subset includes every choice.
const catalogueIds = ['film', 'tv', 'anime', 'game'] as const;

export function catalogueCategory(id: string, parent?: string) {
	return catalogueIds.find(category => category === id) ?? catalogueIds.find(category => category === parent);
}

export function catalogueName(id: string, fallback: string, parent?: string) {
	const key = catalogueCategory(id, parent);
	return key ? i18n.ts._starterInterest[key] : fallback;
}

export const workCategories: Record<'bangumi' | 'neodb', string[]> = {
	bangumi: ['anime'],
	neodb: [...catalogueIds],
};

export const categoryIcons = [...new Set(['category', ...starterCategories().map(item => item.icon)])];

export function categoryIcon(icon: string) {
	return categoryIcons.includes(icon) ? 'ti ti-' + icon : 'ti ti-category';
}

export function categoryHash(id: string) {
	return ['anime', 'game', 'art'].includes(id) ? id : 'interest-' + id;
}

export function categoryTopics(rows: Category[], selected: Category | undefined, picks: Record<string, string[]>, trends: string[]) {
	const included = selected ? rows.filter(row => row.id === selected.id || row.parent === selected.id) : rows;
	const words = topicNames(included.flatMap(row => row.keywords.length || row.topics.length ? row.keywords : [row.name]));
	return topicNames([
		...included.flatMap(row => Object.hasOwn(picks, row.id) ? picks[row.id] : []),
		...(selected ? trends.filter(tag => words.some(word => tag.includes(word))) : trends.slice(0, 6)),
		...included.flatMap(row => row.topics),
		...included.flatMap(row => row.works?.flatMap(workTags) ?? []),
		...words,
	]);
}

export function mergeCategories(rows: Category[], from: Category, into: Category): Category[] {
	if (from.id === into.id || from.parent !== into.parent) return rows;
	return rows.filter(row => row.id !== from.id).map(row => {
		if (row.parent === from.id) return { ...row, parent: into.id };
		if (row.id !== into.id) return row;
		return { ...row, works: [...(into.works ?? []), ...(from.works ?? [])], topics: topicNames([...into.topics, ...from.topics]), keywords: topicNames([...into.keywords, ...from.keywords]) };
	});
}

export function catalogueCategories(rows: Category[]) {
	return catalogueIds.flatMap(id => {
		const row = rows.find(item => item.id === id && !item.hidden);
		return row ? [{ ...row, name: catalogueName(id, row.name) }] : [];
	});
}

export function unrankedSuggestions<T extends { id: string }>(...shelves: (readonly T[] | undefined)[]): T[] {
	const unique = new Map<string, T>();
	for (const shelf of shelves) {
		for (const work of shelf ?? []) {
			if (!unique.has(work.id)) unique.set(work.id, work);
			if (unique.size === 5) return [...unique.values()];
		}
	}
	return [...unique.values()];
}

export type StarterWork = Pick<Work, 'tag' | 'title' | 'cover'>;

// Round-robin across selected categories so the first shelf isn't all films.
export function starterWorks(shelves: readonly (readonly StarterWork[])[]) {
	const unique = new Map<string, StarterWork>();
	const depth = Math.max(0, ...shelves.map(items => items.length));
	for (let i = 0; i < depth; i++) {
		for (const items of shelves) {
			const work = items[i];
			const tag = work && topicName(work.tag);
			if (tag && !unique.has(tag)) unique.set(tag, { ...work, tag });
		}
	}
	return [...unique.values()];
}
