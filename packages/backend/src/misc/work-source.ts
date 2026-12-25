/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { promotionalTitle } from './work-quality.js';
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

	const parts: string[] = [];

	function add(label: string, value: unknown, limit = 45) {
		const text = clean(names(typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : value)
			.replace(/\s+/g, ' ').replaceAll(' · ', '・'), limit);
		if (text && text !== '-' && text !== '0') parts.push(label + '：' + text);
	}

	switch (category) {
		case 'anime':
		case 'film':
		case 'tv':
			add('地区', row.area, 18);
			add('时长', row.duration, 15);
			add('季', row.season_number, 6);
			add('类型', row.genre);
			add('制作', field('动画制作'));
			add('导演', field('导演') ?? row.director);
			add('原作', field('原作'));
			add('主演', row.actor, 92);
			add('编剧', field('脚本') ?? row.playwright);
			break;
		case 'manga':
		case 'novel':
			add('作者', field('作者'));
			add('原作', field('原作'));
			add('作画', field('作画'));
			add('插图', field('插图'));
			add('出版社', field('出版社'));
			add('卷数', field('册数') ?? field('卷数') ?? row.volumes);
			add('话数', field('话数') ?? row.eps);
			add('ISBN', field('ISBN'));
			break;
		case 'book':
			add('作者', row.author);
			add('出版社', row.publisher);
			add('ISBN', row.isbn);
			add('页数', row.pages);
			break;
		case 'music':
			return clean([...new Set((bgm ? [field('艺术家') ?? field('作曲'), field('厂牌')] : [row.artist, row.company]).map(names).filter(Boolean))].join(' · '), 320);
		case 'game':
			add('开发', row.developer);
			add('类型', row.genre);
			add('平台', row.platform, 125);
			add('发行', row.publisher);
			break;
	}
	return parts.reduce((result, part) => {
		const next = result ? result + ' · ' + part : part;
		return next.length <= 320 ? next : result;
	}, '');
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

function animated(genre: unknown) {
	return Array.isArray(genre) && genre.some(value => typeof value === 'string' && /^(?:animation|anime|动画|動畫|アニメ)$/iu.test(value.trim()));
}

// NeoDB can return the requested translation as both title and display_title.
// Only take a single alternate name from the same film/game. A TV title can
// describe the entire series instead of the season in the response.
function localizedAlias(row: Record<string, unknown>, title: string): string {
	if (!Array.isArray(row.localized_title)) return '';
	const entries = row.localized_title.slice(0, 32).map(record);
	const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
	const numbers = (s: string) => key(s).match(/[0-9]+/gu)?.join(',') ?? '';
	for (const lang of ['en', 'ja']) {
		const names = new Set(entries.filter(x => x.lang === lang).map(x => clean(x.text, 121))
			.filter(s => s.length >= 2 && s.length <= 120 && !/[\r\n<>]|https?:/iu.test(s) && key(s) !== key(title) && numbers(s) === numbers(title)));
		if (names.size === 1) {
			const [alias] = names;
			if (!/(?:第.+[季篇部章]|前篇|后篇|後篇|完结篇|剧场版|重制版|\b(?:season|part|remake|remastered|dlc)\b)/iu.test(title + ' ' + alias)) return alias;
		}
	}
	return '';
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
		category = media.category === 'tv' && animated(row.genre) ? 'anime' : media.category;
	}

	const original = clean(bgm ? row.name : row.title, 120);
	const title = clean(bgm ? row.name_cn : row.display_title, 120) || original;
	const stem = [...title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '')].slice(0, 48).join('');
	if (!stem) return null;
	const suffix = topicSuffix.get(category);
	const tag = suffix ? [...stem].slice(0, 45).join('') + '_' + suffix : /^\d+$/.test(stem) ? category + '_' + stem.slice(0, 40) : stem;
	const images = record(row.images);
	const cover = (bgm ? [images.large, images.common, images.medium, images.small] : [row.cover_image_url])
		.map(value => clean(value, 1025))
		.find(url => url.length <= 1024 && /^https:\/\/(?:lain\.bgm\.tv|neodb\.social)\//.test(url)) ?? '';
	const date = (bgm ? [row.date] : [row.year, row.release_date, row.pub_year, row.release_year])
		.map(value => String(value ?? '')).find(value => /^[1-9]\d{3}(?:-|$)/.test(value)) ?? '';
	const year = /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : 0;
	// Bangumi total_episodes may include specials, future placeholders or a running count.
	// A star in the infobox explicitly leaves the final regular count undecided.
	const unknown = bgm && Array.isArray(row.infobox) && row.infobox.some(entry =>
		record(entry).key === '话数' && record(entry).value === '*');
	const count = !unknown && (category === 'anime' || category === 'tv') ? (bgm ? row.eps : row.episode_count) : 0;
	const total = typeof count === 'number' && Number.isInteger(count) && count > 0 && count <= 9999 ? count : 0;
	return {
		sourceUrl, title, tag, category, year, releaseDate: releaseDay(bgm ? row.date : row.release_date), total, cover, mediaInfo: mediaDetails(row, category, bgm),
		bangumiRef: !bgm && category === 'anime' ? bangumiReference(row.external_resources) : null,
		aliases: original && original !== title ? original : (category === 'game' || category === 'film') ? localizedAlias(row, title) : '',
		description: clean(bgm ? row.summary : row.description, 1200),
	};
}

// Reviewed source identities only. Metadata must still pass the ordinary import checks.
export const editorialGames: ReadonlyMap<string, string> = new Map([
	['https://neodb.social/game/3wIiXtHRGLpuvdbKCb5UUk', 'Cast n Chill'],
	['https://neodb.social/game/5vLM38jYG4ZiVlfTdms6EW', '卡厄思梦境'],
	['https://neodb.social/game/1EZcXj3398L8TKZ4ELPIkW', '空洞骑士：丝之歌'],
	['https://neodb.social/game/1maFbOUHincC2EJr3UQR1r', '皮克敏4'],
	['https://neodb.social/game/7S9nbstA3VL3YX1Q63gcSS', '战双帕弥什'],
]);

export function reviewedGame(item: NonNullable<ReturnType<typeof readWork>>) {
	const expected = editorialGames.get(item.sourceUrl);
	return !expected || (item.category === 'game' && item.title === expected && !!item.releaseDate &&
		!!item.cover && item.description.trim().length >= 40 && item.releaseDate.startsWith(item.year + '-'));
}

// Supplemental feeds never provide trusted metadata. Only the canonical detail
// endpoint can confirm an identity, its visibility and its current fields.
const trends = [
	['movie', 'film'], ['game', 'game'], ['tv', 'tv'],
] as const;

export function discoveryFeed(provider: Provider, cursor: number, now = Date.now()) {
	if (provider === 'bangumi') {
		// Alternate the current calendar year in China with all-time hits.
		const year = cursor % 2 === 0 ? new Date(now + 8 * 3600000).getUTCFullYear() : null;
		const offset = (Math.floor(cursor / 2) % (year ? 24 : 100)) * 12;
		const url = 'https://api.bgm.tv/v0/subjects?type=2&sort=rank&limit=36&offset=' + offset;
		return { url: year ? url + '&year=' + year : url, category: 'anime', year };
	}
	const [path, category] = trends[cursor % trends.length];
	return { url: 'https://neodb.social/api/trending/' + path + '/', category, year: null };
}

export function gameSuggestions(cursor: number) {
	const games = [...editorialGames.keys()];
	const offset = Math.floor(cursor / trends.length) % games.length;
	return [...games.slice(offset), ...games.slice(0, offset)];
}

export function feedCandidates(provider: Provider, cursor: number, response: unknown, feed = discoveryFeed(provider, cursor)) {
	const rows = provider === 'bangumi' ? record(response).data : response;
	if (!Array.isArray(rows)) return [];
	const { category, year } = feed;
	const urls = new Set<string>();
	for (const value of rows.slice(0, 100)) {
		const item = readWork(provider, value);
		if (item?.category === category && !promotionalTitle(item.title) && item.cover && (!year || item.year === year)) urls.add(item.sourceUrl);
	}
	// NeoDB lists omit years. Validate them on detail and rotate past
	// incomplete candidates so a bad first entry cannot starve the feed.
	const entries = [...urls];
	const start = provider === 'neodb' && entries.length ? Math.floor(cursor / trends.length) * 2 % entries.length : 0;
	return [...entries.slice(start), ...entries.slice(0, start)];
}

// TV trends contain series, but reviews and progress belong to individual seasons.
function validUuid(value: unknown): value is string {
	return typeof value === 'string' && /^[A-Za-z0-9]{22}$/.test(value);
}

export function trendingShows(data: unknown, cursor: number): string[] {
	if (!Array.isArray(data)) return [];
	const shows = new Set<string>();
	for (const value of data.slice(0, 100)) {
		const row = record(value);
		if (row.type === 'TVShow' && validUuid(row.uuid) && !row.sensitive && !row.nsfw) shows.add(row.uuid);
	}
	const ids = [...shows];
	if (!ids.length) return [];
	const start = Math.floor(cursor / trends.length) * 4 % ids.length;
	return [...ids.slice(start), ...ids.slice(0, start)].slice(0, 4);
}

export function trendingSeasons(id: string, data: unknown): string[] {
	const show = record(data);
	if (show.type !== 'TVShow' || show.uuid !== id || show.sensitive || show.nsfw || !Array.isArray(show.season_uuids)) return [];
	return show.season_uuids.filter(validUuid).slice(-3).reverse().map(uuid => 'https://neodb.social/tv/season/' + uuid);
}

// Only inherit the medium from a reciprocal series link. Never copy series
// dates, episode counts, titles or descriptions onto an individual season.
export function classifySeason(item: NonNullable<ReturnType<typeof readWork>>, data: unknown, parent: unknown) {
	const season = record(data);
	const show = record(parent);
	if (item.category !== 'tv' || season.type !== 'TVSeason' || !validUuid(season.parent_uuid)) return item;
	if (!validUuid(season.uuid) || show.type !== 'TVShow' || show.uuid !== season.parent_uuid ||
		!Array.isArray(show.season_uuids) || !show.season_uuids.includes(season.uuid)) return null;
	if (show.sensitive || show.nsfw) return null;
	if (animated(show.genre)) return { ...item, category: 'anime' };
	if (Array.isArray(show.genre) && show.genre.some(value => typeof value === 'string' && /^(reality|真人秀|综艺)$/i.test(value.trim()))) return null;
	return item;
}
