/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { beforeAll, expect, test } from 'vitest';
import { Redis } from 'ioredis';
import { loadConfig } from '@/config.js';
import { WorkSyncService } from '@/core/WorkSyncService.js';
import type { HttpRequestService } from '@/core/HttpRequestService.js';
import { api, initTestDb, signup } from '../utils.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { MiCommunityPerson } from '@/models/CommunityPerson.js';
import { MiCommunityWorkCredit } from '@/models/CommunityWorkCredit.js';
import { MiMeta } from '@/models/Meta.js';
import { MiWorkSync } from '@/models/WorkSync.js';

let admin: Awaited<ReturnType<typeof signup>>;
let member: Awaited<ReturnType<typeof signup>>;
const guestDenied = { status: 401, body: { error: { code: 'CREDENTIAL_REQUIRED' } } };

beforeAll(async () => {
	// All tests in this file borrow the same database. Create the site owner first.
	admin = await signup({ username: 'root' });
	member = await signup();
});

// Exercise the historical enrichment path against mock providers only.
class CreditFixtureService extends WorkSyncService {
	protected override readonly collectPeople = true;
}

test('person credits follow only the effective public edition, and volume links obey moderation', async () => {
	const db = await initTestDb(true);
	const works = db.getRepository(MiCommunityWork);
	const people = db.getRepository(MiCommunityPerson);
	const sync = db.getRepository(MiWorkSync);
	const redis = new Redis(loadConfig().redis);
	const previousSync = await sync.findOneBy({ provider: 'bangumi' });
	const credit = { key: 'bgm-81', name: '小林', image: '', job: 'author', character: '' };
	const role = { id: 53, name: '海', original: '海', summary: '', main: true, image: '', actors: [{
		id: 81, name: '小林', creditType: 'CV',
		creditSource: 'https://bgm.tv/subject/308/characters', creditFetchedAt: '2026-12-19T08:30:00.000Z',
	}] };
	const ids: string[] = [];

	async function insert(n: number, fields: Partial<MiCommunityWork> = {}) {
		const id = randomUUID();
		await works.insert({
			id, sourceUrl: 'https://bgm.tv/subject/' + n, category: 'manga', categoryName: '漫画', tag: 'series' + n,
			title: '远行' + n, aliases: '', parent: '', year: 2025, cover: '', description: '', total: 0, episodes: 0,
			characters: [], searchText: '', visible: true, featured: false, position: n, ...fields,
		});
		ids.push(id);
		return id;
	}

	try {
		const series = await insert(300, {
			staffData: [credit],
			volumeData: [301, 302, 303, 304, 305, 306, 307].map(id => ({ id, title: '卷' + id, cover: '' })),
			relatedData: [
				{ id: 301, title: '远行301', cover: '', relation: 'sequel' },
				{ id: 999, title: '远行外传', cover: '', relation: 'sideStory' },
			],
		});
		const first = await insert(301, {
			year: 2024, staffData: [credit], description: '第一卷简介', releaseDate: '2024-05-01',
			mediaInfo: 'ISBN：9784044199012 · 页数：120',
		});
		await insert(302, { visible: false, staffData: [credit] });
		await insert(303, { matchState: 'pending', staffData: [credit] });
		await insert(304, { matchState: 'linked', matchId: first });
		await insert(305, { matchState: 'linked', matchId: series });
		await insert(306, { category: 'novel', staffData: [{ ...credit, key: 'bgm-82' }] });
		const voiced = await insert(308, { category: 'anime', categoryName: '动画', castData: [role] });
		const designed = await insert(312, { staffData: [{ ...credit, job: 'characterDesign' }] });
		const theme = await insert(313, { staffData: [{ ...credit, job: '主题歌演出' }] });
		const conflict = await insert(309, { castData: [{ ...role, actors: [] }] });
		await insert(310, { matchState: 'linked', matchId: conflict, castData: [role] });
		await insert(311, { matchState: 'linked', matchId: conflict, year: 2020, staffData: [credit] });
		const show = async (workId: string, personKey = credit.key) => {
			const result = await api('works/show', { workId, personKey }, member);
			expect(result.status).toBe(200);
			return result.body;
		};
		expect(await api('works/show', { workId: series, personKey: credit.key })).toMatchObject(guestDenied);
		const detail = await show(series);
		expect(detail.credits).toEqual([credit]);
		expect(detail.volumes).toMatchObject([
			{ id: 301, workId: first, title: '远行301', releaseDate: '2024-05-01', isbn: '9784044199012', pages: 120, summary: '第一卷简介' },
			{ id: 307, workId: null, releaseDate: '', isbn: '', pages: 0, summary: '' },
		]);
		expect(detail.workRelations).toMatchObject([
			{ id: 301, workId: first, relation: 'sequel', title: '远行301', categoryName: '漫画', year: 2024 },
			{ id: 999, workId: null, relation: 'sideStory', title: '远行外传', categoryName: '', year: 0 },
		]);
		expect(detail.relatedWorks.map(w => w.id).sort()).toEqual([first, voiced, designed, theme].sort());
		expect(detail.relatedWorks.find(w => w.id === voiced)?.jobs).toEqual(['voice']);
		expect((await show(voiced)).cast).toMatchObject([{
			id: 53,
			actors: [{
				id: 81, name: '小林', creditType: 'CV',
				creditSource: 'https://bgm.tv/subject/308/characters', creditFetchedAt: '2026-12-19T08:30:00.000Z',
			}],
		}]);
		expect((await show(series, 'bgm-82')).relatedWorks).toEqual([]);
		expect((await show(voiced)).credits).toMatchObject([{ key: credit.key, job: 'voice', character: role.name }]);
		await people.insert({
			key: credit.key, name: credit.name, localizedName: '小林老师', originalName: '小林原名', aliases: ['K'],
			birthDate: '1980-01-02', image: '', summary: '人物简介', sourceUrl: 'https://bgm.tv/person/81',
			searchText: '小林 小林老师 小林原名 k', fetchedAt: new Date(), sourceAvailable: true,
		});
		expect(await api('works/person', { personKey: credit.key })).toMatchObject(guestDenied);
		const person = await api('works/person', { personKey: credit.key }, member);
		expect(person.status).toBe(200);
		expect(person.body).toMatchObject({
			person: { key: credit.key, name: '小林', localizedName: '小林老师', originalName: '小林原名', aliases: ['K'], birthDate: '1980-01-02', summary: '人物简介' },
			jobs: ['author', 'characterDesign', 'voice', '主题歌演出'], years: [2025, 2024],
			categories: [{ value: 'anime', name: '动画' }, { value: 'manga', name: '漫画' }],
		});
		expect(person.body.works.map(work => work.id).sort()).toEqual([series, first, voiced, designed, theme].sort());
		expect((await api('works/person', { personKey: credit.key, job: 'voice' }, member)).body.works.map(work => work.id)).toEqual([voiced]);
		expect((await api('works/person', { personKey: credit.key, job: 'characterDesign' }, member)).body.works.map(work => work.id)).toEqual([designed]);
		expect((await api('works/person', { personKey: credit.key, job: '主题歌演出' }, member)).body.works.map(work => work.id)).toEqual([theme]);
		expect((await api('works/person', { personKey: credit.key, category: 'anime' }, member)).body.works.map(work => work.id)).toEqual([voiced]);
		expect((await api('works/person', { personKey: credit.key, category: 'anime', job: 'author' }, member)).body.works).toEqual([]);
		expect((await api('works/person', { personKey: credit.key, year: 2024 }, member)).body.works.map(work => work.id)).toEqual([first]);
		expect(await api('works/people', { query: '小林老师' })).toMatchObject(guestDenied);
		expect((await api('works/people', { query: '小林老师' }, member)).body).toMatchObject([{
			key: credit.key, name: '小林', jobs: ['author', 'characterDesign', 'voice', '主题歌演出'], workId: series,
		}]);
		const cachedSync = await sync.findOneBy({ provider: 'bangumi' });
		if (!cachedSync) await sync.insert({ provider: 'bangumi', enabled: false, onDemand: true, hours: 6, keywords: '', revision: randomUUID(), nextRun: new Date(), cursor: 0, failures: 0, history: [] });
		else await sync.update({ provider: 'bangumi' }, { onDemand: true });
		await redis.set('work-volume:307', JSON.stringify({
			id: 307, title: '远行 7', cover: '', releaseDate: '2025-03', isbn: '9784044199029', pages: 180, summary: '第七卷简介',
		}), 'EX', 60);
		expect(await api('works/volume', { workId: series, volumeId: 307 })).toMatchObject(guestDenied);
		expect((await api('works/volume', { workId: series, volumeId: 307 }, member)).body).toEqual({
			id: 307, title: '远行 7', cover: '', releaseDate: '2025-03', isbn: '9784044199029', pages: 180, summary: '第七卷简介',
		});
		await redis.del('work-volume:307');
		const external = new CreditFixtureService(db, {
			async send(url: string) {
				if (url.endsWith('/v0/persons/81')) {
					return { json: async () => ({
						id: 81, type: 1, name: '小林', locked: false,
						images: { medium: 'https://lain.bgm.tv/r/400/pic/crt/l/11/22/81.jpg' },
						birth_year: 1980, birth_mon: 1, birth_day: 2,
						infobox: [{ key: '简体中文名', value: '小林老师' }, { key: '别名', value: [{ k: '罗马字', v: 'Lin' }] }],
						summary: '来源简介',
					}) };
				}
				if (url.endsWith('/v0/subjects/307')) {
					return { json: async () => ({
						id: 307, type: 1, nsfw: false, name: '远行 7', summary: '第七卷来源简介',
						images: { common: 'https://lain.bgm.tv/pic/cover/c/11/22/307.jpg' },
						infobox: [{ key: '发售日', value: '2025-03' }, { key: 'ISBN', value: '9784044199029' }, { key: '页数', value: '180' }],
					}) };
				}
				throw new Error('Unexpected source request');
			},
		} as unknown as HttpRequestService, redis);
		await people.update({ key: credit.key }, { fetchedAt: new Date(0) });
		expect(await external.person(credit.key)).toMatchObject({
			key: credit.key, localizedName: '小林老师', aliases: ['Lin'], birthDate: '1980-01-02', summary: '来源简介',
			sourceAvailable: true, image: 'https://lain.bgm.tv/r/400/pic/crt/l/11/22/81.jpg',
		});
		expect(await external.volumeDetail(307)).toEqual({
			id: 307, title: '远行 7', cover: 'https://lain.bgm.tv/pic/cover/c/11/22/307.jpg',
			releaseDate: '2025-03', isbn: '9784044199029', pages: 180, summary: '第七卷来源简介',
		});
		await redis.del('work-volume:307');
		await works.update(first, { lockedFields: ['mediaInfo'] });
		expect((await show(series)).relatedWorks.map(w => w.id).sort()).toEqual([voiced, designed, theme].sort());
		await works.update(first, { visible: false });
		expect((await show(series)).volumes).toMatchObject([{ id: 307, workId: null }]);
		expect((await show(series)).workRelations).toMatchObject([{ id: 999, workId: null }]);
		await works.update(series, { lockedFields: ['mediaInfo'] });
		expect(await show(series)).toMatchObject({ credits: [], volumes: [], workRelations: [], relatedWorks: [] });
	} finally {
		await redis.del('work-volume:307');
		await redis.quit();
		await people.delete({ key: credit.key });
		if (previousSync) await sync.save(previousSync);
		else await sync.delete({ provider: 'bangumi' });
		if (ids.length) await works.delete(ids);
		await db.destroy();
	}
});

test('works/show attaches curated voice editions only to the adopted public subject', async () => {
	const db = await initTestDb(true);
	const works = db.getRepository(MiCommunityWork);
	const ids: string[] = [];
	const role = {
		id: 89181, name: '阿乌拉', original: 'アウラ', image: '', summary: '', main: false,
		actors: [
			{ id: 5228, name: '竹達彩奈', creditType: 'CV' },
			{ id: 39266, name: '小N', creditType: '中配' },
			{ id: 78953, name: '連思宇', creditType: '中配' },
		],
	};
	const insert = async (source: number, fields: Partial<MiCommunityWork>) => {
		const id = randomUUID();
		await works.insert({
			id, sourceUrl: 'https://bgm.tv/subject/' + source, category: 'anime', categoryName: '动画', tag: 'voice-' + source,
			title: '配音样本 ' + source, aliases: '', parent: '', year: 2024, cover: '', description: '', mediaInfo: '',
			total: 28, episodes: 28, characters: [], searchText: '', visible: true, featured: false, position: source, ...fields,
		});
		ids.push(id);
		return id;
	};
	try {
		const entry = await insert(7500, { castData: [] });
		const linked = await insert(400602, { matchState: 'linked', matchId: entry, castData: [role] });
		expect(await api('works/show', { workId: entry })).toMatchObject(guestDenied);
		const result = await api('works/show', { workId: entry }, member);
		expect(result.status).toBe(200);
		expect(result.body.fieldSources).toContainEqual({ field: 'cast', sourceUrl: 'https://bgm.tv/subject/400602' });
		expect(result.body.cast[0].actors).toMatchObject([
			{
				id: 5228, creditType: 'CV',
				voiceVerifications: [{ edition: 'ja-JP', source: 'frieren-anime.jp', evidence: 'official-cast', checkedOn: '2026-12-19' }],
			},
			{
				id: 39266, creditType: '中配',
				voiceVerifications: [
					{ edition: 'zh-CN', source: 'bilibili-mandarin', evidence: 'platform-cast-list', checkedOn: '2026-12-19' },
					{ edition: 'zh-CN', source: 'wikipedia-characters', evidence: 'secondary-compilation', checkedOn: '2026-12-19' },
				],
			},
			{
				id: 78953, creditType: '中配',
				voiceVerifications: [
					{ edition: 'zh-TW-mandarin', source: 'wikipedia-characters', evidence: 'secondary-compilation', checkedOn: '2026-12-19' },
					{ edition: 'zh-TW-hokkien', source: 'wikipedia-characters', evidence: 'secondary-compilation', checkedOn: '2026-12-19' },
				],
			},
		]);
		const request = { state: 'linked', voiceWorkId: linked } as const;
		expect((await api('admin/work-links', request, member)).status).toBe(403);
		const read = async () => (await api('admin/work-links', request, admin)).body[0];
		const before = await read();
		expect(before.voiceCast?.[0].actors[0].voiceVerifications?.[0].edition).toBe('ja-JP');
		const item = { edition: 'zh-HK-yue', evidence: 'secondary-compilation', sourceUrl: 'https://zh.wikipedia.org/wiki/測試' } as const;
		const voice = { roleId: role.id, actorId: 5228, reset: false, items: [item] };
		const change = { workId: linked, revision: before.revision, voice };
		expect((await api('admin/update-work', change, member)).status).toBe(403);
		for (const invalid of [
			{ ...voice, actorId: 123 },
			{ ...voice, items: [{ ...item, sourceUrl: 'https://example.org/wiki/test' }] },
			{ ...voice, items: [{ ...item, evidence: 'platform-cast-list' as const }] },
		]) {
			expect((await api('admin/update-work', { ...change, voice: invalid }, admin)).status).toBe(400);
		}
		expect((await api('admin/update-work', change, admin)).status).toBe(204);
		expect((await api('admin/update-work', change, admin)).status).toBe(400);
		const currentCast = async () => (await api('works/show', { workId: entry }, member)).body.cast[0].actors;
		expect((await currentCast())[0].voiceVerifications).toMatchObject([item]);
		expect((await currentCast())[1]).toEqual(result.body.cast[0].actors[1]);
		const edited = await read();
		expect(edited.reviewedActors).toEqual(['400602:89181:5228']);
		expect((await api('admin/update-work', { ...change, revision: edited.revision, voice: { ...voice, items: [] } }, admin)).status).toBe(204);
		expect((await currentCast())[0].voiceVerifications).toBeUndefined();
		expect((await api('admin/update-work', { ...change, revision: (await read()).revision, voice: { ...voice, items: [], reset: true } }, admin)).status).toBe(204);
		expect(await currentCast()).toEqual(result.body.cast[0].actors);
		const history = { workId: linked, key: '400602:89181:5228' };
		expect((await api('admin/work-voice-history', history, member)).status).toBe(403);
		const log = await api('admin/work-voice-history', history, admin);
		expect(log.status).toBe(200);
		expect(log.body).toMatchObject([
			{ version: 3, before: { manual: true, items: [] }, after: { manual: false } },
			{ version: 2, before: { manual: true, items: [item] }, after: { manual: true, items: [] } },
			{ version: 1, editorId: admin.id, username: admin.username, before: { manual: false }, after: { manual: true, items: [item] } },
		]);
		expect((await api('admin/work-voice-history', { ...history, beforeVersion: 3, limit: 1 }, admin)).body).toEqual([log.body[1]]);
		expect((await api('admin/work-voice-history', { ...history, workId: entry }, admin)).body).toEqual([]);
		const undo = { ...change, revision: (await read()).revision, voice: { ...voice, items: [], rollbackOf: 2 } };
		expect(undo.revision).not.toBe(before.revision);
		expect((await api('admin/update-work', undo, member)).status).toBe(403);
		for (const invalid of [{ actorId: 39266 }, { reset: true }, { items: [item] }, { rollbackOf: 999 }]) {
			expect((await api('admin/update-work', { ...undo, voice: { ...undo.voice, ...invalid } }, admin)).status).toBe(400);
		}
		expect((await api('admin/update-work', undo, admin)).status).toBe(204);
		expect((await currentCast())[0].voiceVerifications).toEqual(log.body[1].before.items);
		expect((await currentCast())[1]).toEqual(result.body.cast[0].actors[1]);
		expect((await api('admin/update-work', undo, admin)).status).toBe(400);
		const audit = await api('admin/work-voice-history', history, admin);
		expect(audit.body).toHaveLength(4);
		expect(audit.body[0]).toMatchObject({ version: 4, rollbackOf: 2, before: log.body[0].after, after: log.body[1].before });
		expect((await api('admin/update-work', { ...undo, revision: (await read()).revision, voice: { ...undo.voice, rollbackOf: 4 } }, admin)).status).toBe(204);
		expect(await currentCast()).toEqual(result.body.cast[0].actors);
		const castPage = { edition: 'ja-JP', evidence: 'official-cast', sourceUrl: 'https://frieren-anime.jp/character/aura/' } as const;
		const submitted = { ...voice, items: [castPage] };
		const latest = { ...change, revision: (await read()).revision };
		expect((await api('admin/update-work', { ...latest, voice: submitted }, admin)).status).toBe(400);
		expect((await api('admin/update-work', { ...latest, voice: { ...submitted, castChecked: true } }, admin)).status).toBe(204);
		const published = (await currentCast())[0].voiceVerifications;
		expect(published).toMatchObject([{ ...castPage, source: 'frieren-anime.jp' }]);
		const newest = (await api('admin/work-voice-history', history, admin)).body[0];
		expect(newest.after.items).toEqual(published);
		expect((await api('admin/update-work', { ...undo, revision: (await read()).revision, voice: { ...undo.voice, rollbackOf: newest.version } }, admin)).status).toBe(204);
		expect(await currentCast()).toEqual(result.body.cast[0].actors);
		const stored = await works.createQueryBuilder('w').addSelect('w.castData')
			.where('w.id = :id', { id: linked }).getOneOrFail();
		expect(JSON.stringify(stored.castData)).not.toContain('voiceVerifications');

		const wrong = await insert(400603, {
			castData: [{
				...role,
				actors: [{
					...role.actors[2],
					voiceVerifications: [{
						edition: 'zh-CN', source: 'wikipedia-characters', evidence: 'secondary-compilation',
						sourceUrl: 'https://zh.wikipedia.org/wiki/葬送的芙莉蓮角色列表', checkedOn: '2026-12-19',
					}],
				}],
			}],
		});
		const wrongResult = await api('works/show', { workId: wrong }, member);
		expect(wrongResult.status).toBe(200);
		expect(wrongResult.body.cast[0].actors[0]).toMatchObject({ id: 78953, creditType: '中配' });
		expect(wrongResult.body.cast[0].actors[0].voiceVerifications).toBeUndefined();

		const spiritedAwayRole = {
			id: 8258, name: 'ハク', original: 'ハク', image: '', summary: '', main: true,
			actors: [
				{ id: 4258, name: '入野自由', creditType: 'CV' },
				{ id: 45735, name: '井柏然', creditType: '中配' },
				{ id: 78925, name: '汪世瑋', creditType: '中配' },
				{ id: 17363, name: '陳安瑩', creditType: '中配' },
				{ id: 35442, name: 'Jason Marsden', creditType: 'CV' },
			],
		};
		const spiritedAwayFatherRole = {
			id: 116096, name: '荻野明夫', original: '荻野明夫', image: '', summary: '', main: false,
			actors: [
				{ id: 21850, name: '内藤剛志', creditType: 'CV' },
				{ id: 50692, name: '汤水雨', creditType: '中配' },
				{ id: 58219, name: '曹冀魯', creditType: '中配' },
				{ id: 95444, name: '盧雄', creditType: '中配' },
			],
		};
		const spiritedAwayNoFaceRole = {
			id: 110488, name: 'カオナシ', original: 'カオナシ', image: '', summary: '', main: false,
			actors: [
				{ id: 5583, name: '中村彰男', creditType: 'CV' },
				{ id: 45736, name: '彭昱畅', creditType: '中配' },
			],
		};
		const spiritedAway = await insert(311, { castData: [spiritedAwayRole, spiritedAwayFatherRole, spiritedAwayNoFaceRole] });
		const spiritedAwayResult = await api('works/show', { workId: spiritedAway }, member);
		expect(spiritedAwayResult.status).toBe(200);
		expect(spiritedAwayResult.body.cast[0].actors).toMatchObject([
			{
				id: 4258,
				voiceVerifications: [{
					edition: 'ja-JP', source: 'www.waltdisneystudios.jp', evidence: 'official-cast',
					sourceUrl: 'https://www.waltdisneystudios.jp/studio/ghibli/0252',
				}],
			},
			{ id: 45735, voiceVerifications: [{ edition: 'zh-CN', source: 'www.chinanews.com.cn', evidence: 'cast-report' }] },
			{ id: 78925, voiceVerifications: [{ edition: 'zh-TW-mandarin', source: 'wikipedia-characters', evidence: 'secondary-compilation' }] },
			{ id: 17363, voiceVerifications: [{ edition: 'zh-HK-yue', source: 'wikipedia-characters', evidence: 'secondary-compilation' }] },
			{ id: 35442 },
		]);
		expect(spiritedAwayResult.body.cast[0].actors[4].voiceVerifications).toBeUndefined();
		expect(spiritedAwayResult.body.cast[1].actors).toMatchObject([
			{ id: 21850, voiceVerifications: [{ edition: 'ja-JP', source: 'www.waltdisneystudios.jp', evidence: 'official-cast' }] },
			{ id: 50692, voiceVerifications: [{ edition: 'zh-CN', source: 'wikipedia-characters', evidence: 'secondary-compilation' }] },
			{ id: 58219, voiceVerifications: [{ edition: 'zh-TW-mandarin', source: 'wikipedia-characters', evidence: 'secondary-compilation' }] },
			{ id: 95444, voiceVerifications: [{ edition: 'zh-HK-yue', source: 'wikipedia-characters', evidence: 'secondary-compilation' }] },
		]);
		expect(spiritedAwayResult.body.cast[2].actors).toMatchObject([
			{ id: 5583, voiceVerifications: [{ edition: 'ja-JP', source: 'www.bungakuza.com', evidence: 'agency-profile' }] },
			{ id: 45736, voiceVerifications: [{ edition: 'zh-CN', source: 'www.chinanews.com.cn', evidence: 'cast-report' }] },
		]);

		const howlRole = {
			id: 5087, name: 'ハウル', original: 'ハウル', image: '', summary: '', main: true,
			actors: [
				{ id: 4505, name: '木村拓哉', creditType: 'CV' },
				{ id: 82896, name: '于适', creditType: '中配' },
				{ id: 78964, name: '李勇', creditType: '中配' },
				{ id: 7296, name: '王凯', creditType: '中配' },
				{ id: 33363, name: 'Christian Bale', creditType: '英配' },
			],
		};
		const howlSophieRole = {
			id: 8267, name: 'ソフィーハッター', original: 'ソフィーハッター', image: '', summary: '', main: false,
			actors: [
				{ id: 4504, name: '倍賞千恵子', creditType: 'CV' },
				{ id: 38391, name: '林兰', creditType: '中配' },
				{ id: 78967, name: '劉小芸', creditType: '中配' },
				{ id: 78958, name: '王景平', creditType: '中配' },
			],
		};
		const howlCalciferRole = {
			id: 156924, name: 'カルシファー', original: 'カルシファー', image: '', summary: '', main: false,
			actors: [
				{ id: 63789, name: '我修院達也', creditType: 'CV' },
				{ id: 29640, name: '赵震', creditType: '中配' },
				{ id: 78964, name: '李勇', creditType: '中配' },
			],
		};
		const howl = await insert(312, { castData: [howlRole, howlSophieRole, howlCalciferRole] });
		const queue = { state: 'voiceQueue', query: '配音样本 312' } as const;
		expect((await api('admin/work-links', queue, member)).status).toBe(403);
		const pending = await api('admin/work-links', queue, admin);
		expect(pending.status).toBe(200);
		expect(pending.body).toHaveLength(1);
		expect(pending.body[0].voiceCast).toBeUndefined();
		expect(pending.body[0].voiceIssues).toContainEqual({
			key: '312:5087:78964', role: 'ハウル', actor: '李勇', labels: ['中配'], kind: 'missing',
		});
		expect(pending.body[0].voiceIssues).toContainEqual({
			key: '312:5087:7296', role: 'ハウル', actor: '王凯', labels: ['中配'], kind: 'ambiguous',
		});
		expect(pending.body[0].voiceIssues?.some(issue => issue.actor === 'Christian Bale')).toBe(false);
		const howlResult = await api('works/show', { workId: howl }, member);
		expect(howlResult.status).toBe(200);
		expect(howlResult.body.cast[0].actors).toMatchObject([
			{
				id: 4505,
				voiceVerifications: [{
					edition: 'ja-JP', source: 'www.waltdisneystudios.jp', evidence: 'official-cast',
					sourceUrl: 'https://www.waltdisneystudios.jp/studio/ghibli/0601',
				}],
			},
			{ id: 82896, voiceVerifications: [{ edition: 'zh-CN', source: 'm.bjnews.com.cn', evidence: 'cast-report' }] },
			{ id: 78964, voiceVerifications: [{ edition: 'zh-TW-mandarin', source: 'wikipedia-characters', evidence: 'source-needed' }] },
			{ id: 7296 },
			{ id: 33363 },
		]);
		expect(howlResult.body.cast[0].actors[3].voiceVerifications).toBeUndefined();
		expect(howlResult.body.cast[0].actors[4].voiceVerifications).toBeUndefined();
		expect(howlResult.body.cast[1].actors).toMatchObject([
			{ id: 4504, voiceVerifications: [{ edition: 'ja-JP', source: 'www.waltdisneystudios.jp', evidence: 'official-cast' }] },
			{ id: 38391, voiceVerifications: [{ edition: 'zh-CN', source: 'wikipedia-characters', evidence: 'source-needed' }] },
			{ id: 78967, voiceVerifications: [{ edition: 'zh-TW-mandarin', source: 'wikipedia-characters', evidence: 'source-needed' }] },
			{ id: 78958 },
		]);
		expect(howlResult.body.cast[1].actors[3].voiceVerifications).toBeUndefined();
		expect(howlResult.body.cast[2].actors[2]).toMatchObject({
			id: 78964,
			voiceVerifications: [{ edition: 'zh-TW-mandarin', source: 'wikipedia-characters', evidence: 'source-needed' }],
		});
	} finally {
		if (ids.length) await works.delete(ids);
		await db.destroy();
	}
});

test('complete animation credits are grouped, filterable and searchable beyond the legacy summary', async () => {
	const db = await initTestDb(true);
	const works = db.getRepository(MiCommunityWork);
	const creditRows = db.getRepository(MiCommunityWorkCredit);
	const ids: string[] = [];
	const insert = async (source: number, title: string, fields: Partial<MiCommunityWork> = {}) => {
		const id = randomUUID();
		await works.insert({
			id, sourceUrl: 'https://bgm.tv/subject/' + source, category: 'anime', categoryName: '动画', tag: title + source,
			title, aliases: '', parent: '', year: 2026, cover: '', description: '', mediaInfo: '', total: 0, episodes: 0,
			characters: [], searchText: '', visible: true, featured: false, position: source, ...fields,
		});
		ids.push(id);
		return id;
	};
	try {
		const summary = { key: 'bgm-999', name: 'Legacy only', job: 'director', character: '', image: '' };
		const main = await insert(7001, '完整名单', { staffData: [summary] });
		const related = await insert(7002, '人物关联作品');
		await creditRows.insert([
			{ id: randomUUID(), workId: main, key: 'bgm-101', name: '导演甲', job: 'director', character: '', image: '', position: 0 },
			{ id: randomUUID(), workId: main, key: 'bgm-101', name: '导演甲', job: '主题歌演出', character: '', image: '', position: 1 },
			{ id: randomUUID(), workId: main, key: 'bgm-102', name: '作画乙', job: '作画监督助理', character: '', image: '', position: 2 },
			{ id: randomUUID(), workId: main, key: 'bgm-103', name: '制作丙', job: '制作进行', character: '', image: '', position: 3 },
			{ id: randomUUID(), workId: related, key: 'bgm-102', name: '作画乙', job: 'keyAnimation', character: '', image: '', position: 0 },
		]);
		expect(await api('works/credits', { workId: main, offset: 0, limit: 2 })).toMatchObject(guestDenied);
		const first = await api('works/credits', { workId: main, offset: 0, limit: 2 }, member);
		expect(first.status).toBe(200);
		expect(first.body).toMatchObject({
			total: 3,
			jobs: ['director', '主题歌演出', '作画监督助理', '制作进行'],
			jobGroups: {
				creative: ['director', '作画监督助理'],
				voice: [],
				production: ['制作进行'],
				music: ['主题歌演出'],
				other: [],
			},
			items: [
				{ key: 'bgm-101', name: '导演甲', jobs: ['director', '主题歌演出'] },
				{ key: 'bgm-102', name: '作画乙', jobs: ['作画监督助理'] },
			],
		});
		expect(first.body.items.flatMap((person: { key: string }) => person.key)).not.toContain('bgm-999');
		const second = await api('works/credits', { workId: main, offset: 2, limit: 2 }, member);
		expect(second.body).toMatchObject({
			total: 3, items: [{ key: 'bgm-103', jobs: ['制作进行'] }],
		});
		const filtered = await api('works/credits', { workId: main, job: '主题歌演出', offset: 0, limit: 20 }, member);
		expect(filtered.body).toMatchObject({
			total: 1, jobs: ['director', '主题歌演出', '作画监督助理', '制作进行'],
			items: [{ key: 'bgm-101', jobs: ['主题歌演出'], credits: [{ job: '主题歌演出' }] }],
		});
		const creative = await api('works/credits', { workId: main, group: 'creative', offset: 0, limit: 20 }, member);
		expect(creative.body).toMatchObject({
			total: 2,
			items: [
				{ key: 'bgm-101', jobs: ['director'] },
				{ key: 'bgm-102', jobs: ['作画监督助理'] },
			],
		});
		const music = await api('works/credits', { workId: main, group: 'music', offset: 0, limit: 20 }, member);
		expect(music.body).toMatchObject({
			total: 1,
			items: [{ key: 'bgm-101', jobs: ['主题歌演出'] }],
		});
		const production = await api('works/credits', { workId: main, group: 'production', offset: 0, limit: 20 }, member);
		expect(production.body).toMatchObject({
			total: 1,
			items: [{ key: 'bgm-103', jobs: ['制作进行'] }],
		});
		const searched = await api('works/credits', { workId: main, query: '乙', offset: 0, limit: 20 }, member);
		expect(searched.body).toMatchObject({
			total: 1,
			items: [{ key: 'bgm-102', name: '作画乙' }],
		});
		const combined = await api('works/credits', { workId: main, group: 'creative', job: '主题歌演出', offset: 0, limit: 20 }, member);
		expect(combined.body).toMatchObject({ total: 0, items: [] });
		const detail = await api('works/show', { workId: main, personKey: 'bgm-102' }, member);
		expect(detail.status).toBe(200);
		expect(detail.body.credits).toContainEqual({
			key: 'bgm-102', name: '作画乙', job: '作画监督助理', character: '', image: '',
		});
		expect(detail.body.relatedWorks).toMatchObject([{ id: related }]);
		const person = await api('works/person', { personKey: 'bgm-102' }, member);
		expect(person.status).toBe(200);
		expect(person.body.works.map((work: { id: string }) => work.id).sort()).toEqual([main, related].sort());
		expect(person.body.jobs).toEqual(['keyAnimation', '作画监督助理']);
	} finally {
		if (ids.length) await works.delete(ids);
		await db.destroy();
	}
});

test('source imports store a complete credit list and a later empty response keeps the previous cache', async () => {
	const db = await initTestDb(true);
	const works = db.getRepository(MiCommunityWork);
	const credits = db.getRepository(MiCommunityWorkCredit);
	const sync = db.getRepository(MiWorkSync);
	const meta = db.getRepository(MiMeta);
	const redis = new Redis(loadConfig().redis);
	const previousMeta = await meta.findOne({ where: {}, order: { id: 'DESC' } });
	const metaId = previousMeta?.id ?? randomUUID().replaceAll('-', '');
	const previousSync = await sync.findOneBy({ provider: 'bangumi' });
	const userId = randomUUID();
	const subject = { id: 7101, type: 2, name: '完整名单', name_cn: '完整名单', nsfw: false, eps: 12 };
	const crew = Array.from({ length: 400 }, (_, index) => ({
		id: 800000 + index, name: 'Animator ' + index, type: 1, relation: index === 0 ? '导演' : '原画',
	}));
	const roster = { rows: crew };
	const service = new CreditFixtureService(db, {
		async send(url: string) {
			if (url.includes('/search/')) return { json: async () => ({ data: [subject] }) };
			if (url.endsWith('/7101')) return { json: async () => subject };
			if (url.endsWith('/7101/persons')) return { json: async () => roster.rows };
			if (url.endsWith('/7101/subjects')) return { json: async () => [] };
			throw new Error('Unexpected source request');
		},
	} as unknown as HttpRequestService, redis);
	let ticket: string | undefined;
	let workId: string | undefined;
	try {
		if (!previousMeta) await meta.insert({ id: metaId });
		await meta.update({ id: metaId }, {
			interestCategories: [{
				id: 'anime', parent: '', name: '动画', icon: 'movie', cover: '', topics: [], keywords: [],
				hidden: false, featured: false, home: false,
			}],
		});
		await sync.upsert({
			provider: 'bangumi', enabled: false, onDemand: true, hours: 6, keywords: '', revision: randomUUID(),
			nextRun: new Date(), cursor: 0, failures: 0, history: [],
		}, ['provider']);
		const candidates = await service.lookup(userId, 'bangumi', subject.name_cn, 'anime');
		ticket = candidates?.[0]?.ticket;
		expect(ticket).toBeTruthy();
		workId = (await service.importWork(userId, ticket!))!;
		expect(workId).toBeTruthy();
		let work = await works.createQueryBuilder('w').addSelect('w.staffData')
			.where('w.id = :id', { id: workId }).getOneOrFail();
		expect(work.staffData).toHaveLength(64);
		const rows = await credits.find({ where: { workId }, order: { position: 'ASC' } });
		expect(rows).toHaveLength(400);
		expect(rows[0]).toMatchObject({ key: 'bgm-800000', job: 'director', position: 0 });
		expect(rows[399]).toMatchObject({ key: 'bgm-800399', job: 'keyAnimation', position: 399 });
		roster.rows = [];
		await service.importWork(userId, ticket!);
		expect(await credits.countBy({ workId })).toBe(400);
		work = await works.createQueryBuilder('w').addSelect('w.staffData')
			.where('w.id = :id', { id: workId }).getOneOrFail();
		expect(work.staffData).toHaveLength(64);
		roster.rows = crew.slice(0, 2);
		await service.importWork(userId, ticket!);
		expect(await credits.countBy({ workId })).toBe(2);
		expect((await credits.find({ where: { workId }, order: { position: 'ASC' } })).map(row => row.key))
			.toEqual(['bgm-800000', 'bgm-800001']);
	} finally {
		if (ticket) await redis.del('work-lookup:' + userId + ':' + ticket);
		if (workId) await works.delete(workId);
		await db.query('DELETE FROM community_person WHERE "key" = ANY($1::text[])', [crew.map(row => 'bgm-' + row.id)]);
		if (previousMeta) await meta.update({ id: previousMeta.id }, { interestCategories: previousMeta.interestCategories });
		else await meta.delete({ id: metaId });
		if (previousSync) await sync.save(previousSync);
		else await sync.delete({ provider: 'bangumi' });
		await redis.quit();
		await db.destroy();
	}
});

test('existing animations refresh complete credits on demand with single-flight, backoff and visibility checks', async () => {
	const db = await initTestDb(true);
	const works = db.getRepository(MiCommunityWork);
	const credits = db.getRepository(MiCommunityWorkCredit);
	const sync = db.getRepository(MiWorkSync);
	const redis = new Redis(loadConfig().redis);
	const previousSync = await sync.findOneBy({ provider: 'bangumi' });
	const ids: string[] = [];
	const crew = Array.from({ length: 120 }, (_, index) => ({
		id: 930000 + index, name: '按需人员 ' + index, type: 1,
		relation: index === 0 ? '导演' : '原画',
	}));
	const route = (source: number) => `https://api.bgm.tv/v0/subjects/${source}/persons`;
	const insert = async (source: number, fields: Partial<MiCommunityWork> = {}) => {
		const id = randomUUID();
		await works.insert({
			id, sourceUrl: 'https://bgm.tv/subject/' + source, category: 'anime', categoryName: '动画', tag: 'on-demand-' + source,
			title: '按需补全 ' + source, aliases: '', parent: '', year: 2026, cover: '', description: '', mediaInfo: '',
			total: 12, episodes: 12, characters: [], searchText: '', visible: true, featured: false, position: source,
			staffData: [{ key: 'bgm-930000', name: '按需人员 0', job: 'director', character: '', image: '' }],
			...fields,
		});
		ids.push(id);
		return id;
	};
	let calls = 0;
	let recovered = false;
	const service = new CreditFixtureService(db, {
		async send(url: string) {
			calls++;
			if (url === route(7201) || (recovered && url === route(7202))) {
				await new Promise(resolve => setTimeout(resolve, 80));
				return { json: async () => crew };
			}
			if (url === route(7202)) {
				await new Promise(resolve => setTimeout(resolve, 30));
				throw new Error('provider unavailable');
			}
			if (url === route(7205)) {
				return { json: async () => [] };
			}
			throw new Error('Unexpected source request: ' + url);
		},
	} as unknown as HttpRequestService, redis);
	const waitUntil = async (fn: () => Promise<boolean>, label: string) => {
		const started = Date.now();
		while (Date.now() - started < 8000) {
			if (await fn()) return;
			await new Promise(resolve => setTimeout(resolve, 50));
		}
		throw new Error('Timed out waiting for ' + label);
	};
	try {
		await redis.del('wowcool:work-credits:rate:bangumi');
		if (previousSync) await sync.update({ provider: 'bangumi' }, { enabled: false, onDemand: false });
		else await sync.insert({
			provider: 'bangumi', enabled: false, onDemand: false, hours: 6, keywords: '', revision: randomUUID(),
			nextRun: new Date(), cursor: 0, failures: 0, history: [],
		});
		const existing = await insert(7201);
		const book = await insert(7206, { category: 'manga' });
		const { WorkFullCredits1797606630010 } = await import('../../migration/1797606630010-WorkFullCredits.js');
		const migration = new WorkFullCredits1797606630010();
		await db.transaction(async manager => {
			await manager.query('CREATE SCHEMA credit_migration_test');
			await manager.query('SET LOCAL search_path TO credit_migration_test');
			await manager.query('CREATE TABLE community_work AS SELECT id, category, "staffData" FROM public.community_work WHERE id IN ($1, $2)', [existing, book]);
			await manager.query('ALTER TABLE community_work ADD PRIMARY KEY (id)');
			await migration.up(manager);
			expect(await manager.query('SELECT "workId" FROM community_work_credit')).toEqual([{ workId: book }]);
			await migration.down(manager);
			await manager.query('DROP TABLE community_work');
			await manager.query('DROP SCHEMA credit_migration_test');
		});
		expect(await service.requestCreditsRefresh(existing)).toBe('disabled');
		expect(calls).toBe(0);

		await sync.update({ provider: 'bangumi' }, { onDemand: true });
		const states = await Promise.all([
			service.requestCreditsRefresh(existing),
			service.requestCreditsRefresh(existing),
			service.requestCreditsRefresh(existing),
		]);
		expect(states).toEqual(['pending', 'pending', 'pending']);
		await waitUntil(async () => await credits.countBy({ workId: existing }) === 120, 'complete credits');
		await waitUntil(async () => await redis.exists('wowcool:work-credits:lock:' + existing) === 0, 'lock release');
		expect(calls).toBe(1);
		const stored = await credits.find({ where: { workId: existing }, order: { position: 'ASC' } });
		expect(stored).toHaveLength(120);
		expect(stored[0]).toMatchObject({ key: 'bgm-930000', job: 'director', position: 0 });
		expect(stored[119]).toMatchObject({ key: 'bgm-930119', job: 'keyAnimation', position: 119 });
		const legacy = await works.createQueryBuilder('w').addSelect('w.staffData').where('w.id = :id', { id: existing }).getOneOrFail();
		expect(legacy.staffData).toHaveLength(1);
		expect(await api('works/credits', { workId: existing, offset: 0, limit: 100 })).toMatchObject(guestDenied);
		const listed = await api('works/credits', { workId: existing, offset: 0, limit: 100 }, member);
		expect(listed.status).toBe(200);
		expect(listed.body).toMatchObject({ total: 120, refreshPending: false });

		const locked = await insert(7203, { lockedFields: ['mediaInfo'] });
		const hidden = await insert(7204, { visible: false });
		expect(await service.requestCreditsRefresh(locked)).toBe('disabled');
		expect(await service.requestCreditsRefresh(hidden)).toBe('disabled');
		expect(calls).toBe(1);

		const failed = await insert(7202);
		expect(await service.requestCreditsRefresh(failed)).toBe('pending');
		await waitUntil(async () => await redis.exists('wowcool:work-credits:failure:' + failed) === 1, 'failure backoff');
		await waitUntil(async () => await redis.exists('wowcool:work-credits:lock:' + failed) === 0, 'failed lock release');
		expect(await credits.countBy({ workId: failed })).toBe(0);
		expect(await service.requestCreditsRefresh(failed)).toBe('backoff');
		expect(calls).toBe(2);

		const empty = await insert(7205);
		expect(await service.requestCreditsRefresh(empty)).toBe('pending');
		await waitUntil(async () => await redis.exists('wowcool:work-credits:failure:' + empty) === 1, 'empty response backoff');
		await waitUntil(async () => await redis.exists('wowcool:work-credits:lock:' + empty) === 0, 'empty response lock release');
		expect(await redis.ttl('wowcool:work-credits:failure:' + empty)).toBeGreaterThan(290);
		expect(await credits.countBy({ workId: empty })).toBe(0);
		expect(await service.requestCreditsRefresh(empty)).toBe('backoff');
		expect(calls).toBe(3);
		const legacyEmpty = await api('works/credits', { workId: empty, offset: 0, limit: 60 }, member);
		expect(legacyEmpty.status).toBe(200);
		expect(legacyEmpty.body).toMatchObject({ total: 1, refreshPending: false });
		expect(legacyEmpty.body.items[0]).toMatchObject({ key: 'bgm-930000', jobs: ['director'] });
		const cooldown = 'wowcool:work-credits:failure:' + failed;
		expect(await redis.ttl(cooldown)).toBeGreaterThan(290);
		await redis.del(cooldown);
		expect(await service.requestCreditsRefresh(failed)).toBe('pending');
		await waitUntil(async () => await redis.exists('wowcool:work-credits:lock:' + failed) === 0, 'second failure');
		expect(await redis.ttl(cooldown)).toBeGreaterThan(590);
		expect(await redis.ttl(cooldown)).toBeLessThanOrEqual(600);
		expect(calls).toBe(4);
		recovered = true;
		await redis.del(cooldown);
		expect(await service.requestCreditsRefresh(failed)).toBe('pending');
		await waitUntil(async () => await redis.exists('wowcool:work-credits:lock:' + failed) === 0, 'recovery');
		expect(await redis.exists('wowcool:work-credits:attempts:' + failed, cooldown)).toBe(0);
		expect(await credits.countBy({ workId: failed })).toBe(120);
		expect(await service.requestCreditsRefresh(failed)).toBe('ready');
		expect(calls).toBe(5);
	} finally {
		await redis.del('wowcool:work-credits:rate:bangumi');
		for (const id of ids) {
			await redis.del(
				'wowcool:work-credits:lock:' + id,
				'wowcool:work-credits:attempts:' + id,
				'wowcool:work-credits:failure:' + id,
			);
		}
		if (ids.length) await works.delete(ids);
		await db.query('DELETE FROM community_person WHERE "key" = ANY($1::text[])', [crew.map(row => 'bgm-' + row.id)]);
		if (previousSync) await sync.save(previousSync);
		else await sync.delete({ provider: 'bangumi' });
		await redis.quit();
		await db.destroy();
	}
});
