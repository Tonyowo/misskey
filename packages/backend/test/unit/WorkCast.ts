/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { reviewEvidence } from '@/misc/work-voice-verifications.js';
import { collectCast, readCast, readCastCreditTypes, voiceIssues, withVoiceVerifications } from '@/misc/work-cast.js';

const role = { id: 123, type: 1, name: '空', nsfw: false, images: { medium: 'https://lain.bgm.tv/r/400/pic/crt/l/12/34/123.jpg' } };
const credit = { id: 123, type: 1, actors: [{ id: 99, name: 'A' }, { id: 99, name: 'A' }, { id: 98, locked: true, name: 'B' }] };

afterEach(() => vi.useRealTimers());

test('limits profile requests and rejects unrelated or unsafe data', async () => {
	const result = await collectCast('52', async url => url.endsWith('/characters') ? [credit, { ...credit, id: 124 }] : role, [], 1);
	expect(result?.castIds).toEqual([123]);
	expect(result?.castData[0].actors).toEqual([{ id: 99, name: 'A' }]);
	expect(result?.castData[0].image).toBe(role.images.medium);
	const revised = role.images.medium + '?r=1692974287';
	expect(readCast([credit], new Map([[123, { ...role, images: { medium: revised } }]]))[0].image).toBe(revised);
	expect(readCast([credit], new Map([[123, { ...role, images: { medium: revised + '&token=abc' } }]]))[0].image).toBe('');
	expect(readCast([credit], new Map([[123, { ...role, images: { medium: 'https://example.org/x' } }]]))[0].image).toBe('');
	await expect(collectCast('52', async url => url.endsWith('/characters') ? [credit] : { ...role, id: 9 }, [], 1)).rejects.toThrow();
});

test('revokes withdrawn profiles but leaves existing credits intact during outages', async () => {
	const before = readCast([credit], new Map([[123, role]]));
	expect((await collectCast('52', async url => url.endsWith('/characters') ? [credit] : { ...role, nsfw: true }, before, 1))?.castData).toEqual([]);
	expect((await collectCast('52', async () => [{ ...credit, locked: true }], before, 1))?.castIds).toEqual([]);
	expect(await collectCast('52', async () => [], before, 1)).toBeNull();
});

test('voice actors use only their own approved portraits', () => {
	const images = { medium: 'https://lain.bgm.tv/pic/crt/m/12/34/567.jpg' };
	const row = { ...credit, actors: [{ id: 99, name: 'A', images }, { id: 100, name: 'B', sensitive: true }] };
	const [result] = readCast([row], new Map([[role.id, role]]));
	expect(result.actors).toEqual([{ id: 99, name: 'A', image: images.medium }]);
	expect(result.image).toBe(role.images.medium);
});

test('keeps exact voice credit labels without inferring an edition', async () => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-19T08:30:00.000Z'));
	const page = `
		<a name="id_123"></a>
		<div class="actorBadge badge_actor clearit" attr-rlt-type="0" att-rlt-type-name="CV">
			<a href="/person/99">A</a>
		</div>
		<div class="actorBadge badge_actor clearit" attr-rlt-type="3" att-rlt-type-name="中配">
			<a href='/person/100'>B</a>
		</div>
		<div class="actorBadge badge_actor clearit" attr-rlt-type="3" att-rlt-type-name="&lt;script&gt;">
			<a href="/person/101">C</a>
		</div>
	`;
	expect([...readCastCreditTypes(page)]).toEqual([
		['123:99', 'CV'],
		['123:100', '中配'],
	]);
	const row = { ...credit, actors: [{ id: 99, name: 'A' }, { id: 100, name: 'B' }, { id: 101, name: 'C' }] };
	const [result] = readCast([row], new Map([[role.id, role]]), readCastCreditTypes(page));
	expect(result.actors).toEqual([
		{ id: 99, name: 'A', creditType: 'CV' },
		{ id: 100, name: 'B', creditType: '中配' },
		{ id: 101, name: 'C' },
	]);

	const collected = await collectCast('52', async url => url.endsWith('/characters') && url.includes('api.bgm.tv') ? [row] : role, [], 1, async () => page);
	expect(collected?.castData[0].actors).toEqual([
		{ id: 99, name: 'A', creditType: 'CV', creditSource: 'https://bgm.tv/subject/52/characters', creditFetchedAt: '2026-12-19T08:30:00.000Z' },
		{ id: 100, name: 'B', creditType: '中配', creditSource: 'https://bgm.tv/subject/52/characters', creditFetchedAt: '2026-12-19T08:30:00.000Z' },
		{ id: 101, name: 'C' },
	]);

	const after = await collectCast('52', async url => url.endsWith('/characters') && url.includes('api.bgm.tv') ? [row] : role, collected!.castData, 1, async () => { throw new Error('offline'); });
	expect(after?.castData).toEqual(collected?.castData);
	const unchangedMarkup = await collectCast('52', async url => url.endsWith('/characters') && url.includes('api.bgm.tv') ? [row] : role, collected!.castData, 1, async () => '<html>temporarily changed</html>');
	expect(unchangedMarkup?.castData).toEqual(collected?.castData);
});

test('drops conflicting voice labels and rejects untrusted stored provenance', async () => {
	const page = `
		<a name="id_123"></a>
		<div class="actorBadge" att-rlt-type-name="CV"><a href="/person/99">A</a></div>
		<div class="actorBadge" att-rlt-type-name="中配"><a href="/person/99">A</a></div>
	`;
	expect([...readCastCreditTypes(page)]).toEqual([]);
	const fetch = async (url: string) => url.endsWith('/characters') ? [credit] : role;
	const data = (await collectCast('52', fetch, [], 1, async () => page))!.castData;
	const url = 'https://bgm.tv/subject/52';
	expect(voiceIssues(data, url, null)).toEqual([{
		key: '52:123:99', role: '空', actor: 'A', labels: ['CV', '中配'], kind: 'conflict',
	}]);
	expect(voiceIssues(data, url, { '52:123:99': [] })).toEqual([]);
	expect(withVoiceVerifications(data, url)[0].actors[0]).toEqual({ id: 99, name: 'A' });
	expect((await collectCast('52', fetch, data, 1, async () => ''))?.castData).toEqual(data);

	const row = { ...credit, actors: [{ id: 99, name: 'A' }] };
	const accepted = readCast([row], new Map([[role.id, role]]), new Map([['123:99', {
		type: 'CV', source: 'https://bgm.tv/subject/52/characters', fetchedAt: '2026-12-19T08:30:00.000Z',
	}]]));
	expect(accepted[0].actors[0]).toEqual({
		id: 99, name: 'A', creditType: 'CV', creditSource: 'https://bgm.tv/subject/52/characters', creditFetchedAt: '2026-12-19T08:30:00.000Z',
	});
	const rejected = readCast([row], new Map([[role.id, role]]), new Map([['123:99', {
		type: 'CV', source: 'https://example.org/subject/52/characters', fetchedAt: 'yesterday',
	}]]));
	expect(rejected[0].actors[0]).toEqual({ id: 99, name: 'A', creditType: 'CV' });
});

test('attaches curated editions only to the adopted subject and supports multiple editions per actor', () => {
	const cast = [{
		id: 89181, name: '阿乌拉', original: 'アウラ', image: '', summary: '', main: false,
		actors: [
			{ id: 5228, name: '竹達彩奈', creditType: 'CV' },
			{ id: 39266, name: '小N', creditType: '中配' },
			{ id: 78953, name: '連思宇', creditType: '中配' },
		],
	}];
	const wiki = {
		source: 'wikipedia-characters',
		evidence: 'secondary-compilation',
		sourceUrl: 'https://zh.wikipedia.org/wiki/葬送的芙莉蓮角色列表',
		checkedOn: '2026-12-19',
	};
	const result = withVoiceVerifications(cast, 'https://bgm.tv/subject/400602');
	expect(result[0].actors).toEqual([
		{ id: 5228, name: '竹達彩奈', creditType: 'CV', voiceVerifications: [{ edition: 'ja-JP', source: 'frieren-anime.jp', evidence: 'official-cast', sourceUrl: 'https://frieren-anime.jp/staffcast/', checkedOn: '2026-12-19' }] },
		{
			id: 39266, name: '小N', creditType: '中配',
			voiceVerifications: [
				{ edition: 'zh-CN', source: 'bilibili-mandarin', evidence: 'platform-cast-list', sourceUrl: 'https://www.bilibili.com/bangumi/media/md26650111', checkedOn: '2026-12-19' },
				{ edition: 'zh-CN', ...wiki },
			],
		},
		{
			id: 78953, name: '連思宇', creditType: '中配',
			voiceVerifications: [
				{ edition: 'zh-TW-mandarin', ...wiki },
				{ edition: 'zh-TW-hokkien', ...wiki },
			],
		},
	]);
	expect(cast[0].actors[0]).toEqual({ id: 5228, name: '竹達彩奈', creditType: 'CV' });

	const wrongSubject = [{
		...cast[0],
		actors: [{ ...cast[0].actors[2], voiceVerifications: result[0].actors[2].voiceVerifications }],
	}];
	expect(withVoiceVerifications(wrongSubject, 'https://bgm.tv/subject/400603')[0].actors[0]).toEqual({
		id: 78953, name: '連思宇', creditType: '中配',
	});
	expect(withVoiceVerifications(wrongSubject, 'https://example.org/subject/400602')[0].actors[0]).toEqual({
		id: 78953, name: '連思宇', creditType: '中配',
	});
	const unrelatedRole = [{ ...cast[0], id: 89186 }];
	expect(withVoiceVerifications(unrelatedRole, 'https://bgm.tv/subject/400602')[0].actors[2]).toEqual({
		id: 78953, name: '連思宇', creditType: '中配',
	});
});

test('attaches the Spirited Away sample by subject, character and actor without crossing work boundaries', () => {
	const makeRole = (id: number, actorIds: number[]) => ({
		id,
		name: `角色 ${id}`,
		original: '',
		image: '',
		summary: '',
		main: false,
		actors: actorIds.map(actorId => ({ id: actorId, name: `演员 ${actorId}`, creditType: '中配' })),
	});
	const cast = [
		makeRole(8258, [4258, 45735, 78925, 17363, 35442]),
		makeRole(8259, [4530, 45739, 79166]),
		makeRole(8260, [4529, 17324, 78967]),
		makeRole(13299, [26940, 33011, 78920]),
		makeRole(110489, [15626, 19668, 45738]),
		makeRole(110490, [15626, 19668, 45738]),
		makeRole(133409, [6102, 79119]),
		makeRole(42557, [24067, 7280, 79114, 99999]),
		makeRole(116096, [21850, 50692, 58219, 95444]),
		makeRole(70724, [10972, 79168, 18562]),
		makeRole(110488, [5583, 45736]),
		makeRole(999999, [15626]),
	];
	const wiki = {
		source: 'wikipedia-characters',
		evidence: 'secondary-compilation',
		sourceUrl: 'https://zh.wikipedia.org/wiki/千与千寻',
		checkedOn: '2026-12-19',
	};
	const expected: [number, number, 'ja-JP' | 'zh-CN' | 'zh-TW-mandarin' | 'zh-HK-yue'][] = [
		[8258, 4258, 'ja-JP'],
		[8258, 45735, 'zh-CN'],
		[8258, 78925, 'zh-TW-mandarin'],
		[8258, 17363, 'zh-HK-yue'],
		[8259, 4530, 'ja-JP'],
		[8259, 45739, 'zh-CN'],
		[8259, 79166, 'zh-TW-mandarin'],
		[8260, 4529, 'ja-JP'],
		[8260, 17324, 'zh-CN'],
		[8260, 78967, 'zh-TW-mandarin'],
		[13299, 26940, 'ja-JP'],
		[13299, 33011, 'zh-CN'],
		[13299, 78920, 'zh-TW-mandarin'],
		[110489, 15626, 'ja-JP'],
		[110489, 19668, 'zh-CN'],
		[110489, 45738, 'zh-TW-mandarin'],
		[110490, 15626, 'ja-JP'],
		[110490, 19668, 'zh-CN'],
		[110490, 45738, 'zh-TW-mandarin'],
		[42557, 24067, 'ja-JP'],
		[42557, 7280, 'zh-CN'],
		[42557, 79114, 'zh-TW-mandarin'],
		[116096, 21850, 'ja-JP'],
		[116096, 50692, 'zh-CN'],
		[116096, 58219, 'zh-TW-mandarin'],
		[116096, 95444, 'zh-HK-yue'],
		[70724, 10972, 'ja-JP'],
		[110488, 5583, 'ja-JP'],
		[110488, 45736, 'zh-CN'],
		[133409, 6102, 'ja-JP'],
		[133409, 79119, 'zh-TW-mandarin'],
	];
	const result = withVoiceVerifications(cast, 'https://bgm.tv/subject/311');
	expect(expected).toHaveLength(31);
	for (const [roleId, actorId, edition] of expected) {
		const actor = result.find(role => role.id === roleId)?.actors.find(item => item.id === actorId);
		const source = edition === 'ja-JP'
			? actorId === 5583
				? { source: 'www.bungakuza.com', evidence: 'agency-profile', sourceUrl: 'https://www.bungakuza.com/member/prof/nakamura-akio.htm' }
				: { source: 'www.waltdisneystudios.jp', evidence: 'official-cast', sourceUrl: 'https://www.waltdisneystudios.jp/studio/ghibli/0252' }
			: [45735, 45739, 33011, 45736, 19668].includes(actorId)
				? { source: 'www.chinanews.com.cn', evidence: 'cast-report', sourceUrl: 'https://www.chinanews.com.cn/yl/2019/06-12/8862859.shtml' }
				: wiki;
		expect(actor?.voiceVerifications).toEqual([{ edition, checkedOn: '2026-12-19', ...source }]);
	}

	// English, conflicting and unfamiliar actors do not inherit their role's
	// other verified editions, and an unrelated character reusing Yubaba's
	// actor IDs does not inherit either role's rows.
	expect(result[0].actors.find(actor => actor.id === 35442)?.voiceVerifications).toBeUndefined();
	expect(result.find(role => role.id === 70724)?.actors.find(actor => actor.id === 79168)?.voiceVerifications).toBeUndefined();
	expect(result.find(role => role.id === 70724)?.actors.find(actor => actor.id === 18562)?.voiceVerifications).toBeUndefined();
	expect(result.find(role => role.id === 42557)?.actors.find(actor => actor.id === 99999)?.voiceVerifications).toBeUndefined();
	expect(result.find(role => role.id === 999999)?.actors[0].voiceVerifications).toBeUndefined();

	// Equal integer IDs in the first curated work must remain isolated.
	expect(withVoiceVerifications(cast, 'https://bgm.tv/subject/400602')[0].actors[0].voiceVerifications).toBeUndefined();
	expect(cast[0].actors[0]).not.toHaveProperty('voiceVerifications');
});

test('attaches the Howl sample by subject, character and actor without guessing omitted regional rows', () => {
	const makeRole = (id: number, actorIds: number[]) => ({
		id,
		name: `角色 ${id}`,
		original: '',
		image: '',
		summary: '',
		main: false,
		actors: actorIds.map(actorId => ({ id: actorId, name: `演员 ${actorId}`, creditType: '中配' })),
	});
	const cast = [
		makeRole(5087, [4505, 7296, 78964, 82896]),
		makeRole(8267, [4504, 38391, 40077, 78958, 78967]),
		makeRole(156923, [7713, 63788, 79615, 83378]),
		makeRole(156924, [29640, 63789, 78964, 83381]),
		makeRole(156925, [10972, 79168, 83383]),
		makeRole(156931, [6102, 72269, 77209]),
		makeRole(156932, [3832, 79087, 79110, 79608, 83382]),
		makeRole(156933, [69908]),
		makeRole(156934, [69906, 79114, 79580]),
	];
	const wiki = {
		source: 'wikipedia-characters',
		evidence: 'source-needed',
		sourceUrl: 'https://zh.wikipedia.org/wiki/哈尔的移动城堡',
		checkedOn: '2026-12-19',
	};
	const expected: [number, number, 'ja-JP' | 'zh-CN' | 'zh-TW-mandarin'][] = [
		[156933, 69908, 'ja-JP'],
		[156923, 83378, 'zh-CN'],
		[156924, 83381, 'zh-CN'],
		[156925, 83383, 'zh-CN'],
		[156931, 77209, 'zh-CN'],
		[156932, 83382, 'zh-CN'],
		[5087, 4505, 'ja-JP'],
		[5087, 82896, 'zh-CN'],
		[5087, 78964, 'zh-TW-mandarin'],
		[8267, 4504, 'ja-JP'],
		[8267, 38391, 'zh-CN'],
		[8267, 78967, 'zh-TW-mandarin'],
		[156923, 63788, 'ja-JP'],
		[156923, 79615, 'zh-CN'],
		[156923, 7713, 'zh-TW-mandarin'],
		[156924, 63789, 'ja-JP'],
		[156924, 29640, 'zh-CN'],
		[156924, 78964, 'zh-TW-mandarin'],
		[156925, 10972, 'ja-JP'],
		[156931, 6102, 'ja-JP'],
		[156931, 72269, 'zh-TW-mandarin'],
		[156932, 3832, 'ja-JP'],
		[156932, 79608, 'zh-CN'],
		[156932, 79110, 'zh-TW-mandarin'],
		[156934, 69906, 'ja-JP'],
		[156934, 79114, 'zh-TW-mandarin'],
	];
	const result = withVoiceVerifications(cast, 'https://bgm.tv/subject/312');
	const actorOf = (roleId: number, actorId: number) =>
		result.find(role => role.id === roleId)?.actors.find(actor => actor.id === actorId);
	expect(expected).toHaveLength(26);
	for (const [roleId, actorId, edition] of expected) {
		const source = edition === 'ja-JP'
			? { source: 'www.waltdisneystudios.jp', evidence: 'official-cast', sourceUrl: 'https://www.waltdisneystudios.jp/studio/ghibli/0601' }
			: [82896, 83378, 83381, 83383, 77209, 83382].includes(actorId)
				? { source: 'm.bjnews.com.cn', evidence: 'cast-report', sourceUrl: 'https://m.bjnews.com.cn/detail/1713861324129628.html' }
				: wiki;
		expect(actorOf(roleId, actorId)?.voiceVerifications).toEqual([{ edition, checkedOn: '2026-12-19', ...source }]);
	}

	// Alternate actor names are not merged by assumption. The aged Sophie, the
	// impersonating king's voice, mainland actors absent from the read table and
	// Taiwan actors absent from Bangumi stay unlabelled.
	for (const [roleId, actorId] of [
		[5087, 7296],
		[8267, 40077],
		[8267, 78958],
		[156932, 79087],
		[156934, 79580],
	] as const) {
		expect(actorOf(roleId, actorId)?.voiceVerifications).toBeUndefined();
	}
	// Li Yong remains a pending lead for both roles.
	expect(actorOf(156924, 78964)?.voiceVerifications).toEqual([{ edition: 'zh-TW-mandarin', ...wiki }]);

	// The same Taiwanese actors occur in different works and must keep each
	// work's own source URL rather than sharing an actor-level cache.
	const spiritedAway = withVoiceVerifications([makeRole(8260, [78967])], 'https://bgm.tv/subject/311')[0];
	expect(spiritedAway.actors.find(actor => actor.id === 78967)?.voiceVerifications?.[0].edition).toBe('zh-TW-mandarin');
	expect(spiritedAway.actors.find(actor => actor.id === 78967)?.voiceVerifications?.[0].sourceUrl)
		.toBe('https://zh.wikipedia.org/wiki/千与千寻');
	expect(actorOf(8267, 78967)?.voiceVerifications?.[0].sourceUrl)
		.toBe('https://zh.wikipedia.org/wiki/哈尔的移动城堡');
});

test('review sources require the matching publisher, page type and HTTPS origin', () => {
	for (const [evidence, sourceUrl] of [
		['studio', 'https://www.ghibli.jp/works/laputa/'],
		['studio', 'https://www.madhouse.co.jp/works/2023/works_animation.html'],
		['distributor', 'https://www.e-muse.com.tw/zh/animation/動畫/'],
		['distributor', 'https://www.toho.co.jp/movie/lineup/example'],
		['official-cast', 'https://frieren-anime.jp/staffcast/'],
		['official-cast', 'https://shingeki.tv/final/staff/'],
	] as const) {
		expect(reviewEvidence({ edition: 'ja-JP', evidence, sourceUrl })?.source).toBe(new URL(sourceUrl).hostname);
	}
	for (const sourceUrl of [
		'http://www.ghibli.jp/works/howl/', 'https://www.ghibli.jp/', 'https://www.ghibli.jp.evil.test/works/howl/',
		'https://www.ghibli.jp@evil.test/works/howl/', 'https://www.ghibli.jp:444/works/howl/',
		'https://www.ghibli.jp/works/howl/?next=example', 'https://www.ghibli.jp/works/%2F/',
		'https://frieren-anime.jp/staffcast/', 'https://zh.wikipedia.org/wiki/測試',
	]) {
		expect(reviewEvidence({ edition: 'ja-JP', evidence: 'studio', sourceUrl })).toBeNull();
	}
});

test('reviewed profiles and releases cannot be reused for another film, version or actor', () => {
	const profile = { edition: 'ja-JP', evidence: 'agency-profile', sourceUrl: 'https://www.bungakuza.com/member/prof/nakamura-akio.htm' } as const;
	expect(reviewEvidence(profile, '311', 5583)?.source).toBe('www.bungakuza.com');
	expect(reviewEvidence(profile, '311', 4258)).toBeNull();
	expect(reviewEvidence(profile, '312', 5583)).toBeNull();
	expect(reviewEvidence({ ...profile, edition: 'zh-CN' }, '311', 5583)).toBeNull();
	const cast = [{ id: 89182, name: 'Stark', original: '', image: '', main: false, summary: '', actors: [{ id: 32265, name: 'A' }, { id: 20001, name: 'B' }] }];
	const actors = withVoiceVerifications(cast, 'https://bgm.tv/subject/400602')[0].actors;
	expect(actors.map(actor => actor.voiceVerifications?.[0].evidence)).toEqual(['official-cast', 'secondary-compilation']);
});
