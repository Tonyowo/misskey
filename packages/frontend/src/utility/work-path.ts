/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Only turn canonical local catalog links into internal cards.
export function workPath(value: string, origin = window.location.origin): string {
	if (!value.startsWith(origin + '/works/')) return '';
	const path = value.slice(origin.length);
	return /^\/works\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\?review=[a-zA-Z0-9-]{1,36}(?:&reply=[a-f0-9-]{36})?)?$/.test(path) ? path : '';
}

// Keep the lead source and original order. Any displaced URL stays in the post.
export function notePreviewCards<T extends { path: string }>(cards: T[], editorial: boolean) {
	const visible = cards.slice(0, 3);
	if (editorial && cards.length > visible.length && !visible.some(card => card.path)) {
		const work = cards.find(card => card.path);
		if (work) visible[2] = work;
	}
	return visible;
}

function topicKey(value: string) {
	return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '');
}

// A tag is only a search hint. Preserve season and part labels in searches.
// Restore spaces and punctuation lost in hashtags.
export function editorialWorkSearch(topic: string | null, text: string, origin = window.location.origin) {
	if (!topic || text.includes(origin + '/works/')) return null;
	const key = topicKey(topic);
	if (key.length < 2 || /^\d+$/u.test(key)) return null;
	let query = topic;
	for (const match of text.matchAll(/《([^《》\n]{1,120})》((?:[ \t]*(?:第\s*[一二三四五六七八九十\d]+\s*(?:季度?|期|部分?|篇|章|集|話|话|クール)|最[终終]季|完[结結][篇編]|[上下前后後][篇編]|(?:part\.?|season|cour|s)\s*\d+))*)/giu)) {
		const title = match[1].trim();
		const fullTitle = title + match[2];
		if (topicKey(title) === key || topicKey(fullTitle) === key) {
			query = fullTitle;
			break;
		}
	}
	return query.length <= 120 ? '/works?q=' + encodeURIComponent(query) : null;
}

// Check editions in both the article and its hashtags. Only actual titles in
// the article can be candidates. Never link a sequel to the parent automatically.
const episode = /(?:第\s*)?[\d一二三四五六七八九十百]+\s*(?:季|期|部|篇|章|集|话|話|クール)|[上下前后後]半|[篇編]|最[终終]季|新季|新一季|新作|续作|续集|續作|續集|续季|続編/iu;
const derivative = /[复復]刻版|重制|翻拍|剧场版|特别版|真人版|动画化|电影化|外传|总集|联动|改编|资料片|手游|移动版|手机版|漫画|小说|主题曲|专辑|片尾曲|片头曲|杂志/iu;
const part = /(?:season|part\.?|cour)\s*(?:\d|[ivx]+\b)|(?:^|[^a-z])s\s*\d+|\b(?:season|part|cour|ova|oad|dlc|edition|remake|remaster(?:ed)?)\b/iu;
const suffix = /》\s*(?:\d|:|\(\s*(?:[上下前后後]|\d|[IVX]+\))|[上下前后後]部|[IVX]+(?![a-z]))/iu;

export function editorialTitle(username: string, text: string) {
	const article = text.normalize('NFKC').replace(/https?:\/\/\S+/gu, ' ');
	if (episode.test(article) || derivative.test(article) || part.test(article) || suffix.test(article)) return null;
	const body = article.replace(/(?:^|\s)#\S+/gu, ' ');
	const match = /《([^《》\n]{2,80})》/u.exec(body);
	if (!match || match.index > 42 || body.replace(match[0], '').includes('《')) return null;
	const title = match[1].trim();
	if (topicKey(title).length < 2 || !/\p{L}/u.test(title)) return null;
	if (username === 'game' || username === 'anime') return { query: title, category: username };
	if (username !== 'movie') return null;
	return { query: title, category: /电视剧|剧集|美剧|日剧|韩剧/u.test(body.slice(0, 100)) ? 'tv' : 'film' };
}

// A unique result alone can still be a namesake from the wrong year.
// Require independent evidence in the copy (another name, a credited person
// or studio). A repeated title, hashtag or platform alone is insufficient.
export function exactEditorialWork<T extends { title: string; category: string; parent?: string; aliases: string; mediaInfo: string }>(
	query: { query: string; category: string }, rows: T[], text: string,
) {
	if (rows.length !== 1) return;
	const work = rows[0];
	const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim();
	if (normalize(work.title) !== normalize(query.query)) return;
	const category = ['game', 'anime', 'tv', 'film'].includes(work.category) ? work.category : work.parent;
	if (category !== query.category) return;
	const article = normalize(text).replace(/https?:\/\/\S+|#\S+/gu, ' ').replaceAll(normalize(query.query), ' ');
	const names = work.aliases.split(/[、,，;；|\n]/u);
	for (const field of work.mediaInfo.split(' · ')) {
		const credit = /^(?:导演|主演|开发|发行|制作|原作|编剧)[：:]\s*(.+)/u.exec(field);
		if (credit) names.push(...credit[1].split(/[、,，]/u));
	}
	const supported = names.some(name => {
		const value = normalize(name);
		const key = topicKey(value);
		return key !== topicKey(work.title) && key.length >= 3 && /\p{L}/u.test(key) && !episode.test(value) && !part.test(value) && article.includes(value);
	});
	return supported ? work : undefined;
}
