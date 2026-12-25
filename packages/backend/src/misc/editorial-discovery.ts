/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { admissionIssue } from './work-quality.js';
import { editorialGames, readWork, record } from './work-source.js';
import type { Provider } from '@/models/WorkSync.js';

type Work = NonNullable<ReturnType<typeof readWork>>;
export type NewsTitle = { title: string; category: 'game' | 'anime' | 'film' | 'tv' };
const edition = /第\s*[0-9一二三四五六七八九十百]+\s*[部季期篇章话集]|(?<![a-z])(?:season|part|cour|s)\s*\.?\s*\d+|[前后後上下]篇|最[终終]季|[终終]章|完[结結][篇編]|[上下前后後]半|[上下前后後]編|》\s*(?:[（(][上下前后後][）)]|[\p{Script=Han}]{1,12}[篇編]|(?:part|season)\s*[ivx]+\b)|剧场版|外传|总集篇|特别篇|新一季|新篇|篇章|分篇|》\s*\d+(?![.\d])|[\p{L}]{2,}(?:篇|編)》|续作|重制|翻拍|修复版|手游|移动版|手机版|增强版|资料片|扩展包|联动|原作漫画|原著小说|(?:\b(?:dlc|edition|remake|remaster(?:ed)?|ova|oad|final season)\b)/iu;

export function newsKey(value: string): string {
	return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function newsTitle(desk: string, text: string): NewsTitle | null {
	const body = text.normalize('NFKC').replace(/https?:\/\/\S+|(?:^|\s)#\S+/gu, ' ');
	const match = /《([^《》\n]{2,80})》/u.exec(body);
	if (!match || match.index > 42 || edition.test(body) || /据$|杂志|主题曲|漫画|小说|单曲|专辑/u.test(body.slice(0, match.index))) return null;
	const title = match[1].trim();
	if (!/[\p{L}]/u.test(title) || newsKey(title).length < 2 || /[@#<>]/u.test(title)) return null;
	if (body.replaceAll(match[0], '').includes('《')) return null;
	if (desk === 'game') return { title, category: 'game' };
	if (desk === 'anime') return { title, category: 'anime' };
	if (desk !== 'movie') return null;
	return { title, category: /电视剧|剧集|美剧|日剧|韩剧/u.test(body.slice(0, 100)) ? 'tv' : 'film' };
}

// An unqualified name may refer to an existing season, film or split edition.
export function newsNameKeys(name: string) {
	const prefix = name.split(edition, 1)[0];
	return prefix && prefix !== name ? [newsKey(name), newsKey(prefix)] : [newsKey(name)];
}

export function alreadyKnown(names: Set<string>, work: { title: string; aliases?: string; tag?: string }) {
	return [work.title, work.aliases, work.tag].some(name => name && names.has(newsKey(name)));
}

function exact(title: string, work: Work, row: unknown) {
	const localized = record(row).localized_title;
	const names = [work.title, work.aliases];
	if (Array.isArray(localized)) {
		for (const entry of localized.slice(0, 32)) {
			const text = record(entry).text;
			if (typeof text === 'string') names.push(text);
		}
	}
	const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
	return names.some(name => normalize(name) === normalize(title));
}

export function uniqueNewsHit(provider: Provider, candidate: NewsTitle, data: unknown) {
	const values = record(data).data;
	if (!Array.isArray(values)) throw new Error('Invalid catalogue search');
	const hits = new Map<string, Work>();
	for (const value of values.slice(0, 12)) {
		const item = readWork(provider, value);
		if (item?.category === candidate.category && exact(candidate.title, item, value)) hits.set(item.sourceUrl, item);
	}
	return hits.size === 1 ? [...hits.values()][0] : null;
}

export function approvedNewsDetail(candidate: NewsTitle, hit: Work, item: Work, data: unknown) {
	if (hit.sourceUrl !== item.sourceUrl || hit.category !== item.category || candidate.category !== item.category ||
		(hit.year && hit.year !== item.year) || (hit.total && hit.total !== item.total) ||
		!exact(candidate.title, item, data) || ![item.title, item.aliases].some(name => newsKey(name) === newsKey(candidate.title)) ||
		edition.test(item.title + ' ' + item.aliases) || editorialGames.has(item.sourceUrl) || admissionIssue(item)) return false;
	// Hold incomplete metadata, conflicting release dates and unverified series.
	if (!item.cover || !item.year || !item.releaseDate.startsWith(item.year + '-') || item.description.trim().length < 60 ||
		/暂无简介|暂无介绍|待补充|https?:\/\//iu.test(item.description)) return false;
	// Conflicting launch date and a pre-release synopsis in the source catalogue.
	if (['https://neodb.social/game/12nGDBLmsPTAiPhmEOAUMX', 'https://neodb.social/game/6w5jFO27Gi4GPEBMwN903a'].includes(item.sourceUrl)) return false;
	if (item.category === 'tv') return false;
	if (item.category === 'anime' && (record(data).platform !== 'TV' || !item.total)) return false;
	return true;
}
