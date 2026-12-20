/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { record } from './work-source.js';
import { portrait, type WorkRole } from './work-cast.js';
import type { MiCommunityWork } from '@/models/CommunityWork.js';

export type Credit = { key: string; name: string; job: string; character: string; image: string };
export type Volume = {
	id: number; title: string; cover: string;
	releaseDate?: string; isbn?: string; pages?: number; summary?: string;
};
export type VolumeMeta = { releaseDate: string; isbn: string; pages: number; summary: string };
export type WorkRelationKind = 'prequel' | 'sequel' | 'sideStory' | 'theatrical' | 'original' | 'adaptation'
	| 'series' | 'compilation' | 'alternative' | 'sameWorld' | 'differentWorld';
export type WorkRelation = { id: number; title: string; cover: string; relation: WorkRelationKind };

const jobs = new Map([
	['director', 'director'], ['actor', 'actor'], ['playwright', 'writer'], ['author', 'author'],
	['writer', 'writer'], ['illustrator', 'illustrator'],
	['导演', 'director'], ['監督', 'director'],
	['脚本', 'writer'], ['编剧', 'writer'],
	['作者', 'author'], ['著者', 'author'], ['原作', 'original'], ['原著', 'original'],
	['作画', 'art'], ['插图', 'illustrator'], ['插画', 'illustrator'], ['イラスト', 'illustrator'],
	['人物设定', 'characterDesign'], ['角色设计', 'characterDesign'], ['キャラクターデザイン', 'characterDesign'],
	['系列构成', 'seriesComposition'], ['シリーズ構成', 'seriesComposition'],
	['音乐', 'music'], ['音楽', 'music'],
	['美术监督', 'artDirector'], ['美術監督', 'artDirector'],
	['总作画监督', 'chiefAnimationDirector'], ['総作画監督', 'chiefAnimationDirector'],
	['作画监督', 'animationDirector'], ['作画監督', 'animationDirector'],
	['分镜', 'storyboard'], ['絵コンテ', 'storyboard'],
	['演出', 'episodeDirector'],
	['制片人', 'producer'], ['プロデューサー', 'producer'],
	['音响监督', 'soundDirector'], ['音響監督', 'soundDirector'],
	['色彩设计', 'colorDesign'], ['色彩設計', 'colorDesign'],
	['摄影监督', 'photographyDirector'], ['撮影監督', 'photographyDirector'],
	['剪辑', 'editing'], ['編集', 'editing'],
	['原画', 'keyAnimation'],
]);

// Organization, edition and promotional rows are sometimes stored as person entries by the provider.
const excludedRoles = new Set([
	'出版社', '连载杂志', '书系', '書系', '出品方', '图书品牌', '发行', '発行', '译者', '翻译', '翻譯', '宣传', '協力', '协力', '制作协力', '製作協力',
]);

// Keep the roles readers look for first when a work credits more people than the storage budget.
const staffPriority = new Map<string, number>([
	...['导演', '監督', '总导演', '総監督'].map(role => [role, 0] as const),
	...['系列构成', 'シリーズ構成'].map(role => [role, 1] as const),
	...['脚本', '编剧'].map(role => [role, 2] as const),
	...['原作', '原著'].map(role => [role, 3] as const),
	...['作者', '著者'].map(role => [role, 4] as const),
	...['人物设定', '角色设计', 'キャラクターデザイン'].map(role => [role, 5] as const),
	...['音乐', '音楽'].map(role => [role, 6] as const),
	...['美术监督', '美術監督'].map(role => [role, 7] as const),
	...['音响监督', '音響監督'].map(role => [role, 8] as const),
	...['色彩设计', '色彩設計'].map(role => [role, 9] as const),
	...['摄影监督', '撮影監督'].map(role => [role, 10] as const),
	...['剪辑', '編集'].map(role => [role, 11] as const),
	...['总作画监督', '総作画監督'].map(role => [role, 12] as const),
	...['分镜', '絵コンテ'].map(role => [role, 13] as const),
	...['演出', '主演出', '副导演', '动作导演', '演出助理'].map(role => [role, 14] as const),
	...['制片人', 'プロデューサー', '动画制片人', '总制片人', '执行制片人'].map(role => [role, 15] as const),
	...['作画', '插图', '插画', 'イラスト'].map(role => [role, 16] as const),
	...['作画监督', '作画監督', '动作作画监督', '副人物设定', '主动画师'].map(role => [role, 17] as const),
	...['CG 导演', '3DCG 导演', '2D 设计', '道具设计', '设定', '概念艺术', '美术设计', '美术', '背景美术', '视觉概念', '构图'].map(role => [role, 18] as const),
	...['主题歌演出', '主题歌作词', '主题歌作曲', '主题歌编曲', '插入歌演出', '音乐制作', '音乐监督', '音乐制作人'].map(role => [role, 19] as const),
	...['摄影', '音效', '录音', '动画检查', '上色检查', '色彩指定', '色彩脚本', '副制片人', '助理制片人', '企画', '製作', '制作'].map(role => [role, 20] as const),
]);
const unrankedRole = 21;
const maxStaffRows = 5000;

function staffRank(role: string) {
	return staffPriority.get(role) ?? unrankedRole;
}

function text(value: unknown, limit = 120) {
	return typeof value === 'string' ? Array.from(value.replaceAll(String.fromCharCode(0), '').trim()).slice(0, limit).join('') : '';
}

function validId(id: unknown): id is number {
	return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && id <= 2147483647;
}

function coverUrl(value: unknown) {
	const cover = text(value);
	return /^https:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/cover\/[a-z]\/\w+\/\w+\/[\w-]+\.(jpe?g|png|webp)(\?r=\d+)?$/i.test(cover) ? cover : '';
}

function safeDate(value: unknown) {
	if (typeof value !== 'string' || !/^\d{4}(?:-\d{2})?(?:-\d{2})?$/.test(value)) return '';
	if (/^\d{4}$/.test(value)) return Number(value) >= 1000 && Number(value) <= 9999 ? value : '';
	const [year, month, day] = value.split('-').map(Number);
	if (month < 1 || month > 12) return '';
	if (day && (day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate())) return '';
	return value;
}

function volumeMeta(row: Record<string, unknown>): VolumeMeta {
	const info = Array.isArray(row.infobox) ? row.infobox.map(record) : [];
	const field = (...keys: string[]) => info.find(entry => keys.includes(String(entry.key)))?.value;
	const isbnValue = text(field('ISBN', 'ISBN-10')).replace(/\s+/g, '');
	const pagesValue = typeof field('页数', '頁數', 'ページ数') === 'string'
		? /([1-9]\d{0,4})/.exec(String(field('页数', '頁數', 'ページ数')))?.[1]
		: '';
	return {
		releaseDate: safeDate(text(row.date)) || safeDate(text(field('发售日', '發售日', '発売日'))),
		isbn: /^[0-9Xx-]{10,20}$/.test(isbnValue) ? isbnValue : '',
		pages: pagesValue ? Number(pagesValue) : 0,
		summary: text(row.summary, 800),
	};
}

export function readVolumeMeta(input: unknown, id: number): VolumeMeta | undefined {
	const row = record(input);
	if (!validId(id) || row.id !== id || row.type !== 1 || row.nsfw === true || row.locked === true || row.sensitive === true) return;
	return volumeMeta(row);
}

export function readVolumeDetail(input: unknown, id: number) {
	const row = record(input);
	const meta = readVolumeMeta(row, id);
	const title = text(row.name_cn) || text(row.name);
	if (!meta || !title) return;
	const images = record(row.images);
	return {
		id, title,
		cover: coverUrl(images.common) || coverUrl(images.medium) || coverUrl(images.large),
		...meta,
	};
}

export function mediaVolumeMeta(mediaInfo: string): VolumeMeta {
	const attributes = new Map<string, string>();
	for (const part of mediaInfo.split(' · ')) {
		const index = part.indexOf('：');
		if (index <= 0) continue;
		attributes.set(part.slice(0, index), part.slice(index + 1).trim());
	}
	const isbn = (attributes.get('ISBN') ?? '').replace(/\s+/g, '');
	const pages = /^([1-9]\d{0,4})$/.exec(attributes.get('页数') ?? '')?.[1];
	return {
		releaseDate: '',
		isbn: /^[0-9Xx-]{10,20}$/.test(isbn) ? isbn : '',
		pages: pages ? Number(pages) : 0,
		summary: '',
	};
}

const relationKinds = new Map<string, WorkRelationKind>([
	['前传', 'prequel'], ['前篇', 'prequel'],
	['续集', 'sequel'], ['续篇', 'sequel'],
	['番外篇', 'sideStory'], ['番外', 'sideStory'], ['衍生', 'sideStory'], ['外传', 'sideStory'],
	['剧场版', 'theatrical'], ['剧场版动画', 'theatrical'],
	['原作', 'original'],
	['改编', 'adaptation'], ['改编为', 'adaptation'], ['动画', 'adaptation'], ['动画化', 'adaptation'],
	['系列', 'series'],
	['总集篇', 'compilation'], ['総集編', 'compilation'],
	['不同版本', 'alternative'], ['不同演绎', 'alternative'], ['不同演繹', 'alternative'],
	['相同世界观', 'sameWorld'], ['相同世界觀', 'sameWorld'],
	['不同世界观', 'differentWorld'], ['不同世界觀', 'differentWorld'],
]);

export function readRelatedSubjects(input: unknown, parent: number): WorkRelation[] | undefined {
	if (!Array.isArray(input)) return;
	const result = new Map<string, WorkRelation>();
	for (const row of input.slice(0, 200).map(record)) {
		if (!validId(row.id) || row.id === parent || row.locked || row.nsfw || row.sensitive) continue;
		const relation = relationKinds.get(text(row.relation));
		const title = text(row.name_cn) || text(row.name);
		if (!relation || !title || !validId(row.type) || row.type > 6) continue;
		const identity = relation + ':' + row.id;
		if (result.has(identity)) continue;
		result.set(identity, {
			id: row.id, title, relation,
			cover: coverUrl(record(row.images).common) || coverUrl(record(row.images).medium),
		});
		if (result.size >= 24) break;
	}
	return [...result.values()];
}

export function readStaffFull(input: unknown, bgm: boolean): Credit[] | undefined {
	if (!Array.isArray(input)) return;
	const selected: { rank: number; order: number; credit: Credit }[] = [];
	const seen = new Set<string>();
	for (const [order, row] of input.slice(0, maxStaffRows).map(record).entries()) {
		if (row.nsfw || row.locked || row.sensitive) continue;
		const name = text(row.name);
		const role = text(bgm ? row.relation : row.role, 40);
		const job = jobs.get(role) ?? (bgm && role && !excludedRoles.has(role) ? role : undefined);
		const id = bgm ? validId(row.id) && row.type === 1 && row.id : /^(?:https:\/\/neodb\.social)?\/api\/people\/([A-Za-z0-9]{22})\/?$/.exec(text(row.person_url))?.[1];
		if (!job || !id || !name) continue;
		const key = (bgm ? 'bgm-' : 'neo-') + id;
		const character = text(row.character_name);
		const identity = JSON.stringify([key, job, character]);
		if (seen.has(identity)) continue;
		seen.add(identity);
		selected.push({
			rank: bgm ? staffRank(role) : 0,
			order,
			credit: { key, name, job, character, image: bgm ? portrait(row.images) : '' },
		});
	}
	return selected.sort((a, b) => a.rank - b.rank || a.order - b.order).map(item => item.credit);
}

export function readStaff(input: unknown, bgm: boolean): Credit[] | undefined {
	return readStaffFull(input, bgm)?.slice(0, 64);
}

export function workCredits(rows: MiCommunityWork[], cast: WorkRole[]) {
	const unique = new Map<string, Credit>();
	for (const row of rows) {
		for (const credit of row.staffData ?? []) {
			const id = JSON.stringify([credit.key, credit.job, credit.character]);
			if (!unique.has(id)) unique.set(id, credit);
		}
	}
	for (const role of cast) {
		for (const actor of role.actors) {
			const key = 'bgm-' + actor.id;
			unique.set(key + ':' + role.id, { key, name: actor.name, job: 'voice', character: role.name, image: actor.image ?? '' });
		}
	}
	return [...unique.values()];
}

export function creditSources(work: MiCommunityWork, linked: MiCommunityWork[], urls: string[]) {
	if (work.lockedFields.includes('mediaInfo')) return [];
	return [work, ...linked.filter(row => row.sourceUrl && urls.includes(row.sourceUrl) && !row.lockedFields.includes('mediaInfo'))];
}

// The series count, episode numbers and similarly named books are not volume identities.
export function readVolumes(input: unknown, parent: number): Volume[] | undefined {
	if (!Array.isArray(input)) return;
	const volumes = new Map<number, Volume>();
	for (const row of input.slice(0, 1000).map(record)) {
		if (row.type !== 1 || row.relation !== '单行本' || !validId(row.id) || row.id === parent || row.locked || row.nsfw || row.sensitive) continue;
		const title = text(row.name_cn) || text(row.name);
		if (!title) continue;
		const cover = coverUrl(record(row.images).common) || coverUrl(record(row.images).medium);
		volumes.set(row.id, { id: row.id, title, cover, ...volumeMeta(row) });
		if (volumes.size >= 200) break;
	}
	return [...volumes.values()].sort((a, b) => a.title.localeCompare(b.title, 'zh', { numeric: true }));
}
