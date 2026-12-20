/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import type { entities } from 'misskey-js';
import Cast from '@/pages/kuping-cast.vue';
import CreditSource from '@/pages/kuping-credit-source.vue';
import Person from '@/pages/kuping-person.vue';
import Relations from '@/pages/kuping-relations.vue';
import { creditLabel, relationGroup, relationLabel } from '@/pages/kuping-media.js';
import { isVerifiedVoiceEdition, verifiedVoiceGroups, voiceEditionLabels } from '@/pages/kuping-voice.js';
import { i18n } from '@/i18n.js';

const getWork = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: getWork }));
vi.mock('@/utility/share-url.js', () => ({ shareUrl: vi.fn() }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => url }));
vi.mock('@/router.js', () => ({ mainRouter: {}, useRouter: () => ({}) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));

const global = { stubs: {
	PageWithHeader: { template: '<main><slot name="header"/><slot/></main>' },
	MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
	MkLoading: true, MkError: true,
} };
const kp = i18n.ts._kuping;
const actor = { key: 'bgm-7', job: 'voice', name: 'Lin', image: '', character: 'Star' };

afterEach(() => {
	cleanup();
	getWork.mockReset();
});

test('character cards use portrait art and keep role and every voice actor separately clickable', async () => {
	const cast = Array.from({ length: 8 }, (_, index) => ({
		id: index + 1,
		name: '角色 ' + (index + 1),
		original: 'Role ' + (index + 1),
		image: 'https://example.com/role-' + (index + 1) + '.jpg',
		summary: '',
		main: index === 0,
		actors: [
			{
				id: 100 + index, name: '声优 ' + (index + 1), image: 'https://example.com/actor-' + (index + 1) + '.jpg',
				...(index === 0 ? {
					creditType: 'CV',
					creditSource: 'https://bgm.tv/subject/52/characters',
					creditFetchedAt: '2026-12-19T08:30:00.000Z',
				} : {}),
			},
			...(index === 0 ? [{ id: 200, name: '配音二', image: '', creditType: '中配' }] : []),
		],
	}));
	const work = { id: 'a', cast, credits: [] } as unknown as entities.WorksShowResponse;
	const view = render(Cast, { props: { work }, global });

	expect(view.getByRole('heading', { name: kp.castTitle + ' 8' })).toBeTruthy();
	expect(view.getByText('角色 1').closest('a')?.getAttribute('href')).toBe('/works/a/characters/1');
	expect(view.getByText('Role 1').closest('a')?.getAttribute('href')).toBe('/works/a/characters/1');
	expect(view.getByText('声优 1').closest('a')?.getAttribute('href')).toBe('/works/a/people/bgm-100');
	expect(view.getByText('配音二').closest('a')?.getAttribute('href')).toBe('/works/a/people/bgm-200');
	expect(view.getByText('角色 1').closest('a')?.contains(view.getByText('声优 1').closest('a'))).toBe(false);
	expect(view.getByText(kp.leadRole)).toBeTruthy();
	expect(view.getAllByText(kp.otherRole)).toHaveLength(5);
	expect(view.getByText(i18n.tsx._kuping.voiceActorCount({ count: 2 }))).toBeTruthy();
	expect(view.queryByText(i18n.tsx._kuping.voiceActorCount({ count: 1 }))).toBeNull();
	expect(view.getByText('CV')).toBeTruthy();
	expect(view.getByText('中配')).toBeTruthy();
	expect(view.getByRole('link', { name: kp.voiceSourceLink }).getAttribute('href')).toBe('https://bgm.tv/subject/52/characters');
	expect(view.container.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-19T08:30:00.000Z');
	expect(view.queryByText('角色 7')).toBeNull();

	await fireEvent.click(view.getByRole('button', { name: kp.castMore }));
	expect(view.getByText('角色 7')).toBeTruthy();
	expect(view.getByText('角色 8')).toBeTruthy();

	await view.rerender({ work, current: cast[0] });
	expect(view.getByRole('heading', { name: kp.sameCast + ' 7' })).toBeTruthy();
	expect(view.queryByText('角色 1')).toBeNull();
	expect(view.getByText('角色 2').closest('a')?.getAttribute('href')).toBe('/works/a/characters/2');
});

test('character cards separate mainland, Taiwan Mandarin and Taiwan Hokkien editions', async () => {
	const wiki = {
		source: 'wikipedia-characters',
		evidence: 'secondary-compilation',
		sourceUrl: 'https://zh.wikipedia.org/wiki/葬送的芙莉蓮角色列表',
		checkedOn: '2026-12-19',
	};
	const cast = [{
		id: 89181, name: '阿乌拉', original: 'アウラ', image: '', summary: '', main: true,
		actors: [
			{ id: 1, name: '日本演员', creditType: 'CV', voiceVerifications: [{ edition: 'ja-JP', ...wiki }] },
			{
				id: 2, name: '大陆演员', creditType: '中配', voiceVerifications: [
					{ edition: 'zh-CN', source: 'bilibili-mandarin', evidence: 'platform-cast-list', sourceUrl: 'https://www.bilibili.com/bangumi/media/md26650111', checkedOn: '2026-12-19' },
					{ edition: 'zh-CN', ...wiki },
				],
			},
			{ id: 3, name: '国语演员', creditType: '中配', voiceVerifications: [{ edition: 'zh-TW-mandarin', ...wiki }] },
			{
				id: 4, name: '双语演员', creditType: '中配', voiceVerifications: [
					{ edition: 'zh-TW-mandarin', ...wiki },
					{ edition: 'zh-TW-hokkien', ...wiki },
				],
			},
			{
				id: 5, name: '未核实演员', creditType: '中配',
				voiceVerifications: [{ edition: 'zh-CN', source: 'bilibili-mandarin', evidence: 'platform-cast-list', sourceUrl: 'https://example.org/fake', checkedOn: '2026-12-19' }],
			},
			{ id: 6, name: '粤语演员', creditType: '中配', voiceVerifications: [{ edition: 'zh-HK-yue', ...wiki }] },
		],
	}];
	const work = { id: 'a', cast, credits: [] } as unknown as entities.WorksShowResponse;
	const view = render(Cast, { props: { work }, global });
	const actorText = (name: string) => view.getByText(name).closest('a')?.textContent ?? '';
	expect(actorText('日本演员')).toContain(kp.voiceEditionJapaneseShort);
	expect(actorText('日本演员')).not.toContain('CV');
	expect(actorText('大陆演员')).toContain(kp.voiceEditionMainlandMandarinShort);
	expect(actorText('大陆演员')).not.toContain('中配');
	expect(actorText('国语演员')).toContain(kp.voiceEditionTaiwanMandarinShort);
	expect(actorText('双语演员')).toContain(kp.voiceEditionTaiwanMandarinShort);
	expect(actorText('双语演员')).toContain(kp.voiceEditionTaiwanHokkienShort);
	expect(actorText('未核实演员')).toContain('未核实演员中配');
	expect(actorText('未核实演员')).not.toContain(kp.voiceEditionTaiwanMandarinShort);
	expect(actorText('粤语演员')).toContain(kp.voiceEditionHongKongCantoneseShort);
	expect(actorText('粤语演员')).not.toContain('中配');
	expect(voiceEditionLabels(cast[0].actors[3], kp, 'full')).toEqual([
		kp.voiceEditionTaiwanMandarinFull,
		kp.voiceEditionTaiwanHokkienFull,
	]);
	expect(verifiedVoiceGroups(cast[0].actors[4])).toEqual([]);
	expect(voiceEditionLabels(cast[0].actors[5], kp, 'full')).toEqual([
		kp.voiceEditionHongKongCantoneseFull,
	]);
});

test('voice label provenance is visible, links only canonical sources and states its limit', async () => {
	const actors = [{
		id: 7, name: 'Lin', creditType: 'CV',
		creditSource: 'https://bgm.tv/subject/52/characters', creditFetchedAt: '2026-12-19T08:30:00.000Z',
	}, {
		id: 8, name: 'Unsafe', creditType: '中配',
		creditSource: 'https://example.org/subject/52/characters', creditFetchedAt: '2026-12-19T08:30:00.000Z',
	}];
	const view = render(CreditSource, { props: { actors }, global });
	expect(view.getByText(kp.voiceSourceLabel + '：')).toBeTruthy();
	expect(view.getByRole('link', { name: kp.voiceSourceLink }).getAttribute('href')).toBe('https://bgm.tv/subject/52/characters');
	expect(view.container.querySelectorAll('a')).toHaveLength(1);
	expect(view.container.querySelector('time')?.textContent).toContain('2026');
	expect(view.getByText(kp.voiceSourceHint)).toBeTruthy();

	await view.rerender({ actors: [{ id: 7, name: 'Lin', creditType: 'CV' }] });
	expect(view.queryByRole('link')).toBeNull();
	expect(view.queryByText(kp.voiceSourceHint)).toBeNull();
});

test('edition evidence shows full names, both sources and the original Bangumi labels', async () => {
	const wiki = {
		source: 'wikipedia-characters',
		evidence: 'secondary-compilation',
		sourceUrl: 'https://zh.wikipedia.org/wiki/葬送的芙莉蓮角色列表',
		checkedOn: '2026-12-19',
	};
	const actors = [{
		id: 1, name: '日本演员', creditType: 'CV',
		creditSource: 'https://bgm.tv/subject/400602/characters', creditFetchedAt: '2026-12-19T03:30:00.000Z',
		voiceVerifications: [{ edition: 'ja-JP', ...wiki }],
	}, {
		id: 2, name: '大陆演员', creditType: '中配',
		creditSource: 'https://bgm.tv/subject/400602/characters', creditFetchedAt: '2026-12-19T03:30:00.000Z',
		voiceVerifications: [
			{ edition: 'zh-CN', source: 'bilibili-mandarin', evidence: 'platform-cast-list', sourceUrl: 'https://www.bilibili.com/bangumi/media/md26650111', checkedOn: '2026-12-19' },
			{ edition: 'zh-CN', ...wiki },
		],
	}, {
		id: 3, name: '双语演员', creditType: '中配',
		voiceVerifications: [{ edition: 'zh-TW-mandarin', ...wiki }, { edition: 'zh-TW-hokkien', ...wiki }],
	}];
	const view = render(CreditSource, { props: { actors }, global });
	expect(view.getByText(kp.voiceEditionJapaneseFull)).toBeTruthy();
	expect(view.getByText(kp.voiceEditionMainlandMandarinFull)).toBeTruthy();
	expect(view.getByText(kp.voiceEditionTaiwanMandarinFull)).toBeTruthy();
	expect(view.getByText(kp.voiceEditionTaiwanHokkienFull)).toBeTruthy();
	const wikiLinks = view.getAllByRole('link', { name: kp.voiceEvidenceWikipedia });
	expect(wikiLinks).toHaveLength(4);
	expect(wikiLinks.every(link => link.getAttribute('href') === wiki.sourceUrl)).toBe(true);
	expect(view.getByRole('link', { name: kp.voiceEvidenceBilibili }).getAttribute('href')).toBe('https://www.bilibili.com/bangumi/media/md26650111');
	expect(view.container.textContent).toContain('CV / 中配');
	expect(view.container.querySelectorAll('time[datetime="2026-12-19"]').length).toBeGreaterThanOrEqual(4);
	expect(view.getByText(kp.voiceEditionHint)).toBeTruthy();
	expect(view.getByText(kp.voiceEvidencePlatformCast)).toBeTruthy();
	expect(view.getAllByText(kp.voiceEvidenceSecondaryCompilation).length).toBeGreaterThan(0);

	await view.rerender({ actors, compact: true });
	expect(view.getAllByRole('link', { name: kp.voiceEvidenceWikipedia })).toHaveLength(1);
	expect(view.getAllByRole('link', { name: kp.voiceEvidenceBilibili })).toHaveLength(1);
	expect(view.getByText(kp.voiceEvidencePlatformCast)).toBeTruthy();
	expect(view.queryByRole('link', { name: kp.voiceSourceLink })).toBeNull();
	expect(view.container.querySelectorAll('time[datetime="2026-12-19"]')).toHaveLength(1);
});

test('edition evidence distinguishes platform lists, secondary compilations and entries still needing a source', () => {
	const actors = [
		{
			id: 1, name: '平台页演员', creditType: '中配',
			voiceVerifications: [{
				edition: 'zh-CN', source: 'bilibili-mandarin', evidence: 'platform-cast-list',
				sourceUrl: 'https://www.bilibili.com/bangumi/media/md26650111', checkedOn: '2026-12-19',
			}],
		},
		{
			id: 2, name: '二次整理演员', creditType: '中配',
			voiceVerifications: [{
				edition: 'zh-TW-mandarin', source: 'wikipedia-characters', evidence: 'secondary-compilation',
				sourceUrl: 'https://zh.wikipedia.org/wiki/千与千寻', checkedOn: '2026-12-19',
			}],
		},
		{
			id: 3, name: '待补来源演员', creditType: '中配',
			voiceVerifications: [{
				edition: 'zh-CN', source: 'wikipedia-characters', evidence: 'source-needed',
				sourceUrl: 'https://zh.wikipedia.org/wiki/哈尔的移动城堡', checkedOn: '2026-12-19',
			}],
		},
		{
			id: 4, name: '未知状态演员', creditType: '中配',
			voiceVerifications: [{
				edition: 'zh-HK-yue', source: 'wikipedia-characters', evidence: 'official-confirmed',
				sourceUrl: 'https://zh.wikipedia.org/wiki/千与千寻', checkedOn: '2026-12-19',
			}],
		},
	];
	const view = render(CreditSource, { props: { actors }, global });
	expect(view.getByText(kp.voiceEvidencePlatformCast)).toBeTruthy();
	expect(view.getByText(kp.voiceEvidenceSecondaryCompilation)).toBeTruthy();
	expect(view.getByText(kp.voiceEvidenceSourceNeeded)).toBeTruthy();
	expect(view.container.querySelector('[data-evidence="source-needed"]')?.textContent).toBe(kp.voiceEvidenceSourceNeeded);
	expect(view.container.textContent).not.toContain(kp.voiceEditionHongKongCantoneseFull);
	expect(verifiedVoiceGroups(actors[3])).toEqual([]);
	expect(isVerifiedVoiceEdition(actors[2])).toBe(false);
	expect(voiceEditionLabels(actors[2], kp)).toEqual(['中配']);
	const pending = actors[2].voiceVerifications[0];
	const platform = actors[0].voiceVerifications[0];
	for (const invalid of [
		{ ...pending, evidence: undefined },
		{ ...pending, evidence: 'platform-cast-list' },
		{ ...platform, evidence: 'secondary-compilation' },
		{ ...platform, edition: 'zh-TW-mandarin' },
	]) {
		expect(verifiedVoiceGroups({ voiceVerifications: [invalid] })).toEqual([]);
	}
	const mixed = { voiceVerifications: [pending, platform] };
	expect(verifiedVoiceGroups(mixed)).toEqual(verifiedVoiceGroups(actors[0]));
	expect(voiceEditionLabels(mixed, kp)).toEqual([kp.voiceEditionMainlandMandarinShort]);
	expect(view.getByText(kp.voiceEditionHint)).toBeTruthy();
});

test('credit groups filter on the server, narrow role options and combine with a debounced name search', async () => {
	vi.useFakeTimers();
	const lead = { key: 'bgm-1', name: 'Lead', image: '', jobs: ['director'], credits: [{ key: 'bgm-1', name: 'Lead', image: '', job: 'director', character: '' }] };
	const music = { key: 'bgm-2', name: 'Composer', image: '', jobs: ['music'], credits: [{ key: 'bgm-2', name: 'Composer', image: '', job: 'music', character: '' }] };
	const jobGroups = { creative: ['director'], voice: [], production: [], music: ['music'], other: ['special'] };
	getWork.mockImplementation(async (endpoint: string, params?: { group?: string; query?: string }) => {
		if (endpoint !== 'works/credits') return {};
		if (params?.query === 'Lead') {
			return { total: 1, jobs: ['director', 'music', 'special'], jobGroups, refreshPending: false, items: [lead] };
		}
		if (params?.group === 'music') {
			return { total: 1, jobs: ['director', 'music', 'special'], jobGroups, refreshPending: false, items: [music] };
		}
		return { total: 1, jobs: ['director', 'music', 'special'], jobGroups, refreshPending: false, items: [lead] };
	});
	const work = { id: 'a', category: 'anime', credits: [actor], workRelations: [], volumes: [] } as unknown as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	try {
		await fireEvent.click(view.getByRole('button', { name: kp.creditsAll }));
		await view.findByText('Lead');
		await fireEvent.click(view.getByRole('button', { name: kp.creditsGroupCreative }));
		await Promise.resolve();
		expect(getWork).toHaveBeenLastCalledWith('works/credits', { workId: 'a', group: 'creative', offset: 0, limit: 60 }, undefined, expect.any(AbortSignal));
		const select = view.getByLabelText(kp.creditsFilterJob) as HTMLSelectElement;
		expect([...select.options].map(option => option.value)).toEqual(['', 'director']);
		await fireEvent.update(select, 'director');
		await Promise.resolve();
		expect(getWork).toHaveBeenLastCalledWith('works/credits', { workId: 'a', job: 'director', group: 'creative', offset: 0, limit: 60 }, undefined, expect.any(AbortSignal));

		const search = view.getByLabelText(kp.creditsSearch);
		await fireEvent.update(search, '  Lead  ');
		expect(getWork).toHaveBeenCalledTimes(3);
		await vi.advanceTimersByTimeAsync(240);
		expect(getWork).toHaveBeenLastCalledWith('works/credits', { workId: 'a', job: 'director', group: 'creative', query: 'Lead', offset: 0, limit: 60 }, undefined, expect.any(AbortSignal));

		await fireEvent.click(view.getByRole('button', { name: kp.creditsGroupMusic }));
		await Promise.resolve();
		expect((view.getByLabelText(kp.creditsFilterJob) as HTMLSelectElement).value).toBe('');
		expect([...(view.getByLabelText(kp.creditsFilterJob) as HTMLSelectElement).options].map(option => option.value)).toEqual(['', 'music']);
		expect(getWork).toHaveBeenLastCalledWith('works/credits', { workId: 'a', group: 'music', query: 'Lead', offset: 0, limit: 60 }, undefined, expect.any(AbortSignal));
	} finally {
		cleanup();
		vi.useRealTimers();
	}
});

test('shelf exposes the local canonical path, labels external editions and collapses long lists', async () => {
	const volumes = Array.from({ length: 7 }, (_, n) => ({ id: n + 1, title: 'Book ' + n, cover: '', workId: n ? null : 'local' }));
	const work = { id: 'a', credits: [actor], volumes } as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	expect(view.getByText('Lin').closest('a')?.getAttribute('href')).toBe('/works/a/people/bgm-7');
	expect(view.getByText('Book 0').closest('a')?.getAttribute('href')).toBe('/works/local');
	expect(view.getByText('Book 1').closest('a')?.href).toBe('https://bgm.tv/subject/2');
	expect(view.queryByText('Book 6')).toBeNull();
	await fireEvent.click(view.getByRole('button', { name: kp.volumeShelf + ' · ' + kp.castMore }));
	expect(view.getByText('Book 6')).toBeTruthy();
	await fireEvent.click(view.getByRole('button', { name: kp.volumeShelf + ' · ' + i18n.ts.showLess }));
	expect(view.queryByText('Book 6')).toBeNull();
});

test('manga and novel shelves explain when volume data is not available', () => {
	for (const category of ['manga', 'novel'] as const) {
		const work = { id: category, category, credits: [], workRelations: [], volumes: [] } as unknown as entities.WorksShowResponse;
		const view = render(Relations, { props: { work }, global });
		expect(view.getByRole('heading', { name: kp.volumeShelf + ' 0' })).toBeTruthy();
		expect(view.getByText(kp.volumeNoInfo)).toBeTruthy();
		cleanup();
	}
});

test('animation credits open as a paged people list and reset when the role filter changes', async () => {
	const lead = { key: 'bgm-1', name: 'Lead', image: '', job: 'director', character: '' };
	const theme = { ...lead, job: '主题歌演出' };
	const animator = { key: 'bgm-2', name: 'Animator', image: '', job: 'keyAnimation', character: '' };
	const jobs = ['director', '主题歌演出', 'keyAnimation'];
	getWork.mockImplementation(async (endpoint: string, params?: { job?: string; offset?: number }) => {
		if (endpoint !== 'works/credits') return {};
		if (params?.job === '主题歌演出') {
			return { total: 1, jobs, items: [{ key: lead.key, name: 'Theme Lead', image: '', jobs: ['主题歌演出'], credits: [theme] }] };
		}
		if (params?.offset) {
			return { total: 2, jobs, items: [{ key: animator.key, name: animator.name, image: '', jobs: ['keyAnimation'], credits: [animator] }] };
		}
		return { total: 2, jobs, items: [{ key: lead.key, name: lead.name, image: '', jobs: ['director', '主题歌演出'], credits: [lead, theme] }] };
	});
	const work = { id: 'a', category: 'anime', credits: [actor], workRelations: [], volumes: [] } as unknown as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	expect(getWork).not.toHaveBeenCalled();
	await fireEvent.click(view.getByRole('button', { name: kp.creditsAll }));
	await view.findByText('Lead');
	expect(view.getByText(i18n.tsx._kuping.creditsProgress({ shown: 1, total: 2 }))).toBeTruthy();
	expect(getWork).toHaveBeenLastCalledWith('works/credits', { workId: 'a', offset: 0, limit: 60 }, undefined, expect.any(AbortSignal));
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.loadMore }));
	await view.findByText('Animator');
	expect(view.getAllByText('Lead')).toHaveLength(1);
	expect(getWork).toHaveBeenLastCalledWith('works/credits', { workId: 'a', offset: 1, limit: 60 }, undefined, expect.any(AbortSignal));
	const select = view.getByLabelText(kp.creditsFilterJob);
	await fireEvent.update(select, '主题歌演出');
	await view.findByText('Theme Lead');
	expect(view.queryByText('Animator')).toBeNull();
	expect(getWork).toHaveBeenLastCalledWith('works/credits', { workId: 'a', job: '主题歌演出', offset: 0, limit: 60 }, undefined, expect.any(AbortSignal));
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.showLess }));
	expect(view.queryByLabelText(kp.creditsFilterJob)).toBeNull();
});

test('animation with no cached credits explains the empty state before the full list is opened', () => {
	const work = { id: 'a', category: 'anime', credits: [], workRelations: [], volumes: [] } as unknown as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	expect(view.getByRole('status').textContent).toContain(kp.creditsEmpty);
	expect(view.getByRole('button', { name: kp.creditsAll })).toBeTruthy();
});

test('background credit refresh updates the open list in place and stops after completion', async () => {
	vi.useFakeTimers();
	const old = { key: 'bgm-1', name: 'Old summary', image: '', job: 'director', character: '' };
	const added = { key: 'bgm-2', name: 'Long tail', image: '', job: 'keyAnimation', character: '' };
	const jobs = ['director', 'keyAnimation'];
	getWork.mockResolvedValueOnce({
		total: 2, jobs, refreshPending: true,
		items: [{ key: old.key, name: old.name, image: '', jobs: ['director'], credits: [old] }],
	}).mockResolvedValueOnce({
		total: 2, jobs, refreshPending: false,
		items: [
			{ key: old.key, name: old.name, image: '', jobs: ['director'], credits: [old] },
			{ key: added.key, name: added.name, image: '', jobs: ['keyAnimation'], credits: [added] },
		],
	});
	const work = { id: 'a', category: 'anime', credits: [actor], workRelations: [], volumes: [] } as unknown as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	try {
		await fireEvent.click(view.getByRole('button', { name: kp.creditsAll }));
		await view.findByText('Old summary');
		expect(view.getByText(kp.creditsRefreshing)).toBeTruthy();
		expect((view.getByRole('button', { name: i18n.ts.loadMore }) as HTMLButtonElement).disabled).toBe(true);
		expect(getWork).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1500);
		await view.findByText('Long tail');
		expect(view.queryByText(kp.creditsRefreshing)).toBeNull();
		expect(getWork).toHaveBeenCalledTimes(2);
		expect(getWork).toHaveBeenLastCalledWith('works/credits', { workId: 'a', offset: 0, limit: 60 }, undefined, expect.any(AbortSignal));
		await vi.advanceTimersByTimeAsync(3000);
		expect(getWork).toHaveBeenCalledTimes(2);
	} finally {
		cleanup();
		vi.useRealTimers();
	}
});

test('person loads reliable profile fields, filters works and keeps only the voiced character', async () => {
	const profile = {
		person: {
			key: actor.key, name: 'Lin', localizedName: '林', originalName: 'Lin Original',
			aliases: ['LinLin'], birthDate: '1990-01-02', summary: 'Profile text', image: '',
			sourceUrl: 'https://bgm.tv/person/7',
		},
		works: [{ id: 'b', title: 'Second', cover: '', categoryName: '动画', year: 2024, jobs: ['voice'] }],
		total: 1, jobs: ['voice', 'actor'], years: [2025, 2024], categories: [{ value: 'anime', name: '动画' }], truncated: false,
	};
	const makeWork = (title: string, id: string, job: string) => ({ id, title, cover: '', categoryName: '动画', year: 2024, jobs: [job] });
	getWork.mockImplementation(async (endpoint: string, params?: { job?: string; year?: number }) => {
		if (endpoint === 'works/person') {
			if (params?.job === 'actor') {
				return { ...profile, works: params.year === 2024 ? [makeWork('Year Pick', 'd', 'actor')] : [makeWork('Acted', 'c', 'actor')] };
			}
			return profile;
		}
		return {
			id: 'a', title: 'First', cover: '', credits: [actor],
			cast: [
				{ id: 7, name: 'Role7', actors: [{
					id: 7, name: actor.name, creditType: 'CV',
					creditSource: 'https://bgm.tv/subject/52/characters', creditFetchedAt: '2026-12-19T08:30:00.000Z',
				}, { id: 70, name: 'Voice Two', creditType: '中配' }] },
				{ id: 8, name: 'Role8', actors: [{ id: 8, name: actor.name }] },
			],
			relatedWorks: [{ id: 'b', title: 'Second', cover: '' }],
		};
	});
	const view = render(Person, { props: { workId: 'a', personKey: actor.key }, global });
	await view.findByText('Second');
	expect(view.getByRole('heading', { name: '林' })).toBeTruthy();
	expect(view.getByText(kp.personOriginalName + ' · Lin Original')).toBeTruthy();
	expect(view.getByText(kp.personAliases + ' · LinLin')).toBeTruthy();
	expect(view.getByText(kp.personBirthDate + ' · 1990-01-02')).toBeTruthy();
	expect(view.getByText('Profile text')).toBeTruthy();
	expect(view.getByText('Role7').closest('a')?.getAttribute('href')).toBe('/works/a/characters/7');
	expect(view.getByText(i18n.tsx._kuping.voiceActorCount({ count: 2 }))).toBeTruthy();
	expect(view.queryByText(i18n.tsx._kuping.voiceActorCount({ count: 1 }))).toBeNull();
	expect(view.getByText('CV')).toBeTruthy();
	expect(view.getByRole('link', { name: kp.voiceSourceLink }).getAttribute('href')).toBe('https://bgm.tv/subject/52/characters');
	expect(view.queryByText('Role8')).toBeNull();
	expect(view.getByText('Second').closest('a')?.getAttribute('href')).toBe('/works/b');
	await fireEvent.update(view.getByLabelText(kp.personFilterJob), 'actor');
	await view.findByText('Acted');
	await fireEvent.update(view.getByLabelText(kp.personFilterYear), '2024');
	await view.findByText('Year Pick');
	const last = getWork.mock.calls.filter(call => call[0] === 'works/person').at(-1);
	expect(last?.[1]).toMatchObject({ personKey: actor.key, job: 'actor', year: 2024, limit: 100 });
	await view.rerender({ workId: 'a', personKey: 'bgm-999' });
	await view.findByText(kp.personMissing);
	expect(view.queryByText('Year Pick')).toBeNull();
});

test('person works load additional pages and reset when the category filter changes', async () => {
	const makeWork = (id: string, title: string, jobs: string[]) => ({ id, title, cover: '', categoryName: '漫画', year: 2024, jobs });
	const profile = {
		person: { key: actor.key, name: 'Lin', localizedName: '', originalName: '', aliases: [], birthDate: '', summary: '', image: '', sourceUrl: '' },
		total: 3, jobs: ['author'], years: [2024],
		categories: [{ value: 'anime', name: '动画' }, { value: 'manga', name: '漫画' }], truncated: false,
	};
	getWork.mockImplementation(async (endpoint: string, params?: { offset?: number; category?: string }) => {
		if (endpoint === 'works/show') return { id: 'a', title: 'First', cover: '', credits: [actor], cast: [], relatedWorks: [] };
		if (params?.category === 'anime') return { ...profile, works: [makeWork('c', 'Anime', ['voice'])], total: 1 };
		if (params?.offset) return { ...profile, works: [makeWork('c', 'Third', ['author'])] };
		return { ...profile, works: [makeWork('a', 'First', ['author']), makeWork('b', 'Second', ['author'])] };
	});
	const view = render(Person, { props: { workId: 'a', personKey: actor.key }, global });
	await view.findByText('Second');
	expect(view.queryByText('Third')).toBeNull();
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.loadMore }));
	await view.findByText('Third');
	expect(view.queryByRole('button', { name: i18n.ts.loadMore })).toBeNull();
	const more = getWork.mock.calls.filter(call => call[0] === 'works/person').at(-1);
	expect(more?.[1]).toMatchObject({ offset: 2, limit: 100 });
	await fireEvent.update(view.getByLabelText(kp.personFilterCategory), 'anime');
	await view.findByText('Anime');
	expect(view.queryByText('Second')).toBeNull();
	const filtered = getWork.mock.calls.filter(call => call[0] === 'works/person').at(-1);
	expect(filtered?.[1]).toMatchObject({ category: 'anime', offset: 0, limit: 100 });
});

test('related works are grouped by explicit relation and keep local links and volume disclosure separate', async () => {
	getWork.mockResolvedValue({
		id: 5, title: 'Vol. 5', cover: '', releaseDate: '2024-02', isbn: '9784044199012', pages: 160, summary: 'Volume summary',
	});
	const work = {
		id: 'a', credits: [],
		workRelations: [
			{ id: 12, title: 'Next', cover: '', relation: 'sequel', workId: 'local', categoryName: '动画', year: 2025 },
			{ id: 13, title: 'Side', cover: '', relation: 'sideStory', workId: null, categoryName: '', year: 0 },
			{ id: 14, title: 'Source', cover: '', relation: 'original', workId: 'manga-local', categoryName: '漫画', year: 2021 },
			{ id: 15, title: 'Adapted', cover: '', relation: 'adaptation', workId: null, categoryName: '', year: 0 },
		],
		volumes: [{ id: 5, title: 'Vol. 5', cover: '', workId: null }],
	} as unknown as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	expect(view.getByRole('heading', { name: kp.seriesTitle + ' 2' })).toBeTruthy();
	expect(view.getByRole('heading', { name: kp.crossMediaTitle + ' 2' })).toBeTruthy();
	expect(view.getByText(kp.relationSequel).closest('a')?.getAttribute('href')).toBe('/works/local');
	expect(view.getByText(kp.relationSideStory).closest('a')?.href).toBe('https://bgm.tv/subject/13');
	expect(view.getByText(kp.relationOriginal).closest('a')?.getAttribute('href')).toBe('/works/manga-local');
	expect(view.getByText(kp.relationAdaptation).closest('a')?.href).toBe('https://bgm.tv/subject/15');
	expect(view.getByText('动画 · 2025')).toBeTruthy();
	expect(view.getByText('漫画 · 2021')).toBeTruthy();
	expect(getWork).not.toHaveBeenCalled();
	await fireEvent.click(view.getByRole('button', { name: kp.volumeDetails + ' · Vol. 5' }));
	await view.findByText('Volume summary');
	expect(view.getByText('2024-02')).toBeTruthy();
	expect(view.getByText('9784044199012')).toBeTruthy();
	expect(view.getByText('160')).toBeTruthy();
	expect(getWork).toHaveBeenCalledWith('works/volume', { workId: 'a', volumeId: 5 }, undefined, expect.any(AbortSignal));
});

test('switching volumes clears the previous details while the next request is pending', async () => {
	let resolveSecond: ((value: unknown) => void) | undefined;
	getWork.mockImplementation(async (_endpoint, params) => {
		if (params?.volumeId === 5) return { id: 5, title: 'Vol. 5', cover: '', releaseDate: '2024-02', isbn: 'isbn-5', pages: 160, summary: 'Summary 5' };
		return new Promise(resolve => { resolveSecond = resolve; });
	});
	const work = {
		id: 'a', credits: [], workRelations: [],
		volumes: [
			{ id: 5, title: 'Vol. 5', cover: '', workId: null },
			{ id: 6, title: 'Vol. 6', cover: '', workId: null },
		],
	} as unknown as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	await fireEvent.click(view.getByRole('button', { name: kp.volumeDetails + ' · Vol. 5' }));
	await view.findByText('Summary 5');
	await fireEvent.click(view.getByRole('button', { name: kp.volumeDetails + ' · Vol. 6' }));
	expect(view.queryByText('Summary 5')).toBeNull();
	expect(view.queryByText('isbn-5')).toBeNull();
	expect(view.getByRole('region').textContent).toContain('Vol. 6');
	resolveSecond?.({ id: 6, title: 'Vol. 6', cover: '', releaseDate: '2024-03', isbn: 'isbn-6', pages: 168, summary: 'Summary 6' });
	await view.findByText('Summary 6');
});

test('a broken portrait falls back to the initial and a missing cover keeps the title', async () => {
	const image = 'data:image/png;base64,AA==';
	const work = {
		id: 'a', credits: [{ ...actor, image }],
		volumes: [{ id: 5, workId: 'b', title: 'Vol. 5', cover: image }],
	} as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	const images = view.container.querySelectorAll('img');
	expect(images.length).toBe(2);
	for (const img of images) await fireEvent.error(img);
	expect(view.container.querySelectorAll('img')).toHaveLength(0);
	expect(view.getByText('L')).toBeTruthy();
	expect(view.getByText('Vol. 5')).toBeTruthy();
});

test('animation roles and extended series relations use localized labels with a source fallback', () => {
	expect(creditLabel('characterDesign')).toBe(kp.creditCharacterDesign);
	expect(creditLabel('storyboard')).toBe(kp.creditStoryboard);
	expect(creditLabel('主题歌演出')).toBe('主题歌演出');
	expect(relationLabel('compilation')).toBe(kp.relationCompilation);
	expect(relationLabel('differentWorld')).toBe(kp.relationDifferentWorld);
	expect(['original', 'adaptation'].map(relationGroup)).toEqual(['crossMedia', 'crossMedia']);
	expect(['sequel', 'theatrical', 'compilation', 'sameWorld'].map(relationGroup)).toEqual(['series', 'series', 'series', 'series']);
});

test('long shelves search all volumes locally and reset the batch and selection', async () => {
	const volumes = Array.from({ length: 51 }, (_, n) => ({
		id: n + 1, title: 'Series 2 第' + (n + 1) + '卷', cover: '', workId: null, isbn: n === 50 ? '978-4-044199012' : '',
	}));
	const work = { id: 'a', credits: [], volumes } as unknown as entities.WorksShowResponse;
	const view = render(Relations, { props: { work }, global });
	const expand = () => fireEvent.click(view.getByRole('button', { name: kp.volumeShelf + ' · ' + kp.castMore }));
	await expand();
	const search = view.getByRole('searchbox');
	const links = () => view.getAllByRole('link');
	expect(links()).toHaveLength(24);
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.loadMore }));
	expect(links()).toHaveLength(48);
	await fireEvent.update(search, '０２');
	expect(links()).toHaveLength(1);
	expect(links()[0].textContent).toContain('第2卷');
	await fireEvent.update(search, '9784044199012');
	expect(links()[0].textContent).toContain('第51卷');
	expect(getWork).not.toHaveBeenCalled();
	getWork.mockReturnValueOnce(new Promise(() => {}));
	await fireEvent.click(view.getByRole('button', { name: kp.volumeDetails + ' · Series 2 第51卷' }));
	await fireEvent.update(search, 'missing');
	expect(view.getByText(kp.volumeNoMatch)).toBeTruthy();
	expect(view.queryByRole('region')).toBeNull();
	expect(getWork.mock.calls[0][3].aborted).toBe(true);
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.clear }));
	expect(links()).toHaveLength(24);
	await fireEvent.update(search, 'series 2 第51');
	expect(links()).toHaveLength(1);
	await view.rerender({ work: { ...work, id: 'b' } });
	expect(links()).toHaveLength(6);
	await expand();
	expect(links()).toHaveLength(24);
});

test('publisher credits display the matched company and reject a mismatched host or category', () => {
	const studio = { edition: 'ja-JP', source: 'www.ghibli.jp', evidence: 'studio', sourceUrl: 'https://www.ghibli.jp/works/laputa/', checkedOn: '2026-12-19' };
	const actor = { creditType: 'CV', voiceVerifications: [
		studio,
		{ ...studio, edition: 'zh-TW-mandarin', evidence: 'distributor', source: 'www.e-muse.com.tw', sourceUrl: 'https://www.e-muse.com.tw/zh/animation/動畫/' },
	] };
	const view = render(CreditSource, { props: { actors: [actor] }, global });
	expect(view.getByRole('link', { name: 'スタジオジブリ' }).getAttribute('href')).toBe(studio.sourceUrl);
	expect(view.getByText(kp.voiceStudio)).toBeTruthy();
	expect(view.getByText(kp.voiceDistributor)).toBeTruthy();
	for (const invalid of [{ ...studio, source: 'www.toho.co.jp' }, { ...studio, evidence: 'official-cast' }]) {
		expect(voiceEditionLabels({ ...actor, voiceVerifications: [invalid] }, kp)).toEqual(['CV']);
	}
});

test('a report on a theatrical dub cannot be mistaken for another actor with a pending source', () => {
	const actors = [
		{ name: '尹正', voiceVerifications: [{ edition: 'zh-CN', source: 'm.bjnews.com.cn', evidence: 'cast-report', sourceUrl: 'https://m.bjnews.com.cn/detail/1713861324129628.html', checkedOn: '2026-12-19' }] },
		{ name: '赵震', creditType: '中配', voiceVerifications: [{ edition: 'zh-CN', source: 'wikipedia-characters', evidence: 'source-needed', sourceUrl: 'https://zh.wikipedia.org/wiki/哈尔的移动城堡', checkedOn: '2026-12-19' }] },
	];
	const view = render(CreditSource, { props: { actors }, global });
	expect(view.getByText(kp.voiceReport).parentElement?.textContent).toContain('尹正');
	expect(view.getByText(kp.voiceEvidenceSourceNeeded).parentElement?.textContent).toContain('赵震');
	expect(voiceEditionLabels(actors[1], kp)).toEqual(['中配']);
});
