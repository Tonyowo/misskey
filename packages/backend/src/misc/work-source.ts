/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Provider } from '@/models/WorkSync.js';

export function record(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

// A season with several related subjects is ambiguous. Never follow supplied URLs.
function bangumiReference(resources: unknown): string | null {
	if (!Array.isArray(resources)) return null;
	const ids = new Set<string>();
	for (const resource of resources) {
		const url = record(resource).url;
		const id = typeof url === 'string' && /^https?:\/\/(?:bgm\.tv|bangumi\.tv|chii\.in)\/subject\/([1-9]\d{0,14})\/?$/.exec(url)?.[1];
		if (id) ids.add('https://bgm.tv/subject/' + id);
	}
	return ids.size === 1 ? [...ids][0] : null;
}

function clean(value: unknown, length: number) {
	return typeof value === 'string' ? [...value.replaceAll(String.fromCharCode(0), '').trim()].slice(0, length).join('') : '';
}

function mediaDetails(row: Record<string, unknown>, category: string, bgm: boolean) {
	const info = Array.isArray(row.infobox) ? row.infobox.map(record) : [];

	function field(key: string) {
		return info.find(entry => entry.key === key)?.value;
	}

	function names(value: unknown) {
		return (Array.isArray(value) ? value.slice(0, 6) : [value])
			.map(v => clean(record(v).v ?? v, 60)).filter(Boolean).join('、');
	}

	let parts: unknown[];
	switch (category) {
		case 'manga':
		case 'novel':
			parts = [field('原作'), field('作者'), field('作画'), field('插图'), field('出版社'), field('ISBN')];
			break;
		case 'book':
			parts = [row.author, row.publisher, row.isbn];
			break;
		case 'music':
			parts = bgm ? [field('艺术家') ?? field('作曲'), field('厂牌')] : [row.artist, row.company];
			break;
		case 'game':
			parts = [row.developer, row.platform];
			break;
		default:
			return '';
	}
	return clean([...new Set(parts.map(names).filter(Boolean))].join(' · '), 320);
}

export function matchesWorkTerm(term: string, item: { title: string; aliases: string; mediaInfo?: string }) {
	const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
	const key = normalize(term);
	return key.length > 0 && [item.title, item.aliases, item.mediaInfo ?? ''].some(name => normalize(name).includes(key));
}

const neoMedia = new Map([
	['Movie', { path: 'movie', category: 'film' }],
	['TVSeason', { path: 'tv/season', category: 'tv' }],
	['Game', { path: 'game', category: 'game' }],
	['Edition', { path: 'book', category: 'book' }],
	['Album', { path: 'album', category: 'music' }],
]);

// Keep existing topic URLs stable and separate new adaptations from the film or anime.
const topicSuffix = new Map([['manga', '漫画'], ['novel', '小说'], ['book', '图书'], ['music', '音乐']]);

// A provider year or month is not a release day. Never parse partial dates as January 1.
export function releaseDay(value: unknown): string {
	if (typeof value !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(value)) return '';
	const date = new Date(value);
	return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : '';
}

export function readWork(provider: Provider, input: unknown) {
	const row = record(input);
	const bgm = provider === 'bangumi';
	if (row.nsfw || row.sensitive) return null;
	let sourceUrl: string;
	let category: string;
	if (bgm) {
		if (row.nsfw !== false || typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id <= 0) return null;
		sourceUrl = 'https://bgm.tv/subject/' + row.id;
		if (row.type === 2) category = 'anime';
		else if (row.type === 3) category = 'music';
		else if (row.type === 1 && row.platform === '漫画') category = 'manga';
		else if (row.type === 1 && row.platform === '小说') category = 'novel';
		else return null;
	} else {
		if (typeof row.uuid !== 'string' || !/^[A-Za-z0-9]{22}$/.test(row.uuid)) return null;
		const media = typeof row.type === 'string' && neoMedia.get(row.type);
		if (!media) return null;
		sourceUrl = 'https://neodb.social/' + media.path + '/' + row.uuid;
		category = media.category === 'tv' && Array.isArray(row.genre) && row.genre.includes('animation') ? 'anime' : media.category;
	}

	const original = clean(bgm ? row.name : row.title, 120);
	const title = clean(bgm ? row.name_cn : row.display_title, 120) || original;
	const stem = [...title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '')].slice(0, 48).join('');
	if (!stem) return null;
	const suffix = topicSuffix.get(category);
	const tag = suffix ? [...stem].slice(0, 45).join('') + '_' + suffix : /^\d+$/.test(stem) ? category + '_' + stem.slice(0, 40) : stem;
	const image = clean(bgm ? record(row.images).large : row.cover_image_url, 1024);
	const cover = /^https:\/\/(?:lain\.bgm\.tv|neodb\.social)\//.test(image) ? image : '';
	const date = String(bgm ? row.date : row.year ?? row.release_date ?? row.pub_year ?? row.release_year);
	const year = /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : 0;
	const count = category === 'anime' || category === 'tv' ? (bgm ? row.eps : row.episode_count) : 0;
	const total = typeof count === 'number' && Number.isInteger(count) && count > 0 && count <= 9999 ? count : 0;
	return {
		sourceUrl, title, tag, category, year, releaseDate: releaseDay(bgm ? row.date : row.release_date), total, cover, mediaInfo: mediaDetails(row, category, bgm),
		bangumiRef: !bgm && category === 'anime' ? bangumiReference(row.external_resources) : null,
		aliases: original !== title ? original : '',
		description: clean(bgm ? row.summary : row.description, 1200),
	};
}
