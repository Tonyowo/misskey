/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test, expect } from 'vitest';
import { mediaVolumeMeta, readRelatedSubjects, readStaff, readStaffFull, readVolumes, readVolumeDetail } from '@/misc/work-relations.js';
import { personSearchText, readPerson } from '@/misc/work-people.js';

test('credits require an identity, preserve multiple jobs and filter non-person and sensitive records', () => {
	const image = 'https://lain.bgm.tv/r/400/pic/crt/l/11/22/33.jpg?r=42';
	const director = { id: 41, name: 'K', type: 1, relation: '导演', images: { medium: image } };
	expect(readStaff([director, director, { ...director, relation: '脚本' }, { ...director, type: 2, id: 42 },
		{ ...director, id: 43, nsfw: true }, { ...director, locked: true, id: 44 }], true)).toMatchObject([
		{ key: 'bgm-41', job: 'director', image }, { key: 'bgm-41', job: 'writer' },
	]);
	const id = 'a'.repeat(22);
	const actor = { name: 'K', role: 'actor', character_name: 'Moon', person_url: '/api/people/' + id };
	expect(readStaff([actor, { ...actor, person_url: 'https://other.invalid/api/people/' + id }, { ...actor, person_url: '' }], false))
		.toEqual([{ key: 'neo-' + id, name: 'K', job: 'actor', character: 'Moon', image: '' }]);
	expect(readStaff(null, true)).toBeUndefined();
});

test('animation roles are kept with source labels, leads outrank large departments and provider organizations are excluded', () => {
	const filler = Array.from({ length: 70 }, (_, index) => ({ id: 100 + index, name: 'Animator ' + index, type: 1, relation: '原画' }));
	const designer = { id: 42, name: 'Designer', type: 1, relation: '人物设定' };
	const director = { id: 41, name: 'Director', type: 1, relation: '导演' };
	const result = readStaff([...filler, designer, { id: 43, name: 'Publisher', type: 1, relation: '出版社' }, director], true)!;
	expect(result).toHaveLength(64);
	expect(result.slice(0, 2)).toMatchObject([
		{ key: 'bgm-41', job: 'director' }, { key: 'bgm-42', job: 'characterDesign' },
	]);
	expect(result.some(credit => credit.key === 'bgm-43')).toBe(false);
	expect(result[2]).toMatchObject({ key: 'bgm-100', job: 'keyAnimation' });
	expect(readStaff([{ id: 51, name: 'Stage', type: 1, relation: '主题歌演出' }, { id: 52, name: 'Assistant', type: 1, relation: '作画监督助理' }], true))
		.toMatchObject([{ key: 'bgm-51', job: '主题歌演出' }, { key: 'bgm-52', job: '作画监督助理' }]);
});

test('complete animation credits retain every credible source role while the legacy summary stays bounded', () => {
	const crew = Array.from({ length: 720 }, (_, index) => ({
		id: 1000 + index, name: 'Crew ' + index, type: 1,
		relation: index % 2 ? '制作进行' : '作画监督助理',
	}));
	const director = { id: 42, name: 'Director', type: 1, relation: '导演' };
	const publisher = { id: 43, name: 'Publisher', type: 1, relation: '出版社' };
	const locked = { id: 44, name: 'Locked', type: 1, relation: '原画', locked: true };
	const full = readStaffFull([...crew, publisher, director, locked], true)!;
	expect(full).toHaveLength(721);
	expect(full[0]).toMatchObject({ key: 'bgm-42', job: 'director' });
	expect(full.filter(credit => credit.job === '制作进行')).toHaveLength(360);
	expect(full.filter(credit => credit.job === '作画监督助理')).toHaveLength(360);
	expect(full.some(credit => credit.key === 'bgm-43' || credit.key === 'bgm-44')).toBe(false);
	expect(readStaff([...crew, director], true)).toHaveLength(64);
});

test('only verified single volumes are ordered naturally and pictures must come from the provider', () => {
	const cover = 'https://lain.bgm.tv/pic/cover/c/11/22/3.jpg';
	const v = { type: 1, id: 42, name: '远行 10', relation: '单行本', images: { common: cover } };
	expect(readVolumes([v, v, { ...v, id: 2, name_cn: '远行 2', images: { medium: cover + '?secret=1' } },
		{ ...v, id: 8, relation: '续集' }, { ...v, id: 9, sensitive: true }, { ...v, id: 5, locked: true },
		{ ...v, id: 4 }, { ...v, id: 3, type: 2 }], 4)).toEqual([
		{ id: 2, title: '远行 2', cover: '', releaseDate: '', isbn: '', pages: 0, summary: '' },
		{ id: 42, title: '远行 10', cover, releaseDate: '', isbn: '', pages: 0, summary: '' },
	]);
	expect(readVolumes(null, 4)).toBeUndefined();
});

test('person profiles accept only a matching public person and keep structured names and dates', () => {
	const image = 'https://lain.bgm.tv/r/400/pic/crt/l/11/22/33.jpg?r=42';
	const row = {
		id: 51, type: 1, name: '水樹奈々', images: { medium: image }, birth_year: 1980, birth_mon: 1, birth_day: 21,
		infobox: [
			{ key: '简体中文名', value: '水树奈奈' },
			{ key: '本名', value: '近藤奈々' },
			{ key: '别名', value: [{ k: '日文名', v: '近藤奈々' }, { k: '罗马字', v: 'Mizuki Nana' }] },
		],
		summary: '人物简介',
	};
	expect(readPerson('bgm-51', row)).toEqual({
		key: 'bgm-51', name: '水樹奈々', localizedName: '水树奈奈', originalName: '近藤奈々',
		aliases: ['Mizuki Nana'], birthDate: '1980-01-21', summary: '人物简介', image,
		sourceUrl: 'https://bgm.tv/person/51',
	});
	expect(personSearchText(readPerson('bgm-51', row)!)).toContain('mizuki nana');
	expect(readPerson('bgm-52', row)).toBeUndefined();
	expect(readPerson('bgm-51', { ...row, type: 2 })).toBeUndefined();
	expect(readPerson('bgm-51', { ...row, locked: true })).toBeUndefined();
	expect(readPerson('neo-' + 'a'.repeat(22), row)).toBeUndefined();
});

test('series links keep only explicit source relations and known targets', () => {
	const cover = 'https://lain.bgm.tv/r/400/pic/cover/l/11/22/34.jpg';
	const row = { id: 12, type: 2, name: '下一部', name_cn: '', relation: '续集', images: { common: cover } };
	expect(readRelatedSubjects([row, row, { ...row, id: 13, relation: '联动' }, { ...row, id: 14, relation: '前传', type: 1 },
		{ ...row, id: 15, relation: '番外篇', nsfw: true }, { ...row, id: 9, relation: '原作', images: { common: 'https://invalid.test/x.jpg' } }], 99))
		.toEqual([
			{ id: 12, title: '下一部', relation: 'sequel', cover },
			{ id: 14, title: '下一部', relation: 'prequel', cover },
			{ id: 9, title: '下一部', relation: 'original', cover: '' },
		]);
	expect(readRelatedSubjects(null, 99)).toBeUndefined();
});

test('series links cover adaptations, franchises, compilations and alternate settings without treating volumes as relations', () => {
	const row = { id: 12, type: 2, name: '关联', name_cn: '', relation: '动画', images: {} };
	const result = readRelatedSubjects([
		row, { ...row, id: 13, type: 1, relation: '系列' }, { ...row, id: 14, relation: '总集篇' },
		{ ...row, id: 15, type: 1, relation: '不同版本' }, { ...row, id: 16, type: 1, relation: '相同世界观' },
		{ ...row, id: 17, relation: '不同世界观' }, { ...row, id: 18, type: 6, relation: '不同演绎' },
		{ ...row, id: 19, type: 4, relation: '联动' }, { ...row, id: 20, type: 1, relation: '单行本' },
		{ ...row, id: 21, relation: '动画', nsfw: true },
	], 99);
	expect(result?.map(item => [item.id, item.relation])).toEqual([
		[12, 'adaptation'], [13, 'series'], [14, 'compilation'], [15, 'alternative'],
		[16, 'sameWorld'], [17, 'differentWorld'], [18, 'alternative'],
	]);
});

test('person profiles keep a source year without inventing a month or day', () => {
	const yearOnly = { id: 52, type: 1, name: '武重洋二', birth_year: null, birth_mon: 19, birth_day: 4, infobox: [{ key: '生日', value: '1964年' }], summary: '' };
	expect(readPerson('bgm-52', yearOnly)?.birthDate).toBe('1964');
	const dashed = { ...yearOnly, id: 53, birth_mon: null, birth_day: null, infobox: [{ key: '生日', value: '1950-12-06' }] };
	expect(readPerson('bgm-53', dashed)?.birthDate).toBe('1950-12-06');
	const monthOnly = { ...yearOnly, id: 54, birth_mon: null, birth_day: null, infobox: [{ key: '生日', value: '1981年4月' }] };
	expect(readPerson('bgm-54', monthOnly)?.birthDate).toBe('1981-04');
});

test('single-volume metadata comes from explicit publication fields and remains optional', () => {
	const row = {
		id: 31, type: 1, nsfw: false, name: '远行 1', name_cn: '远行 第一卷',
		images: { common: 'https://lain.bgm.tv/pic/cover/c/11/22/31.jpg' }, summary: '首卷简介',
		infobox: [{ key: '发售日', value: '2024-05' }, { key: 'ISBN', value: '978-4-04-000001-2' }, { key: '页数', value: '188页' }],
	};
	expect(readVolumeDetail(row, 31)).toEqual({
		id: 31, title: '远行 第一卷', cover: 'https://lain.bgm.tv/pic/cover/c/11/22/31.jpg',
		releaseDate: '2024-05', isbn: '978-4-04-000001-2', pages: 188, summary: '首卷简介',
	});
	expect(readVolumeDetail({ ...row, id: 32 }, 31)).toBeUndefined();
	expect(readVolumeDetail({ ...row, locked: true }, 31)).toBeUndefined();
	expect(mediaVolumeMeta('ISBN：9784044199012 · 页数：120')).toMatchObject({ isbn: '9784044199012', pages: 120 });
});
