/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import type { SearchFilter } from '@/utility/search-session.js';
import SearchResults from '@/pages/search.results.vue';
import { i18n } from '@/i18n.js';

const search = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: search }));
vi.mock('@/composables/use-reading-position.js', () => ({ useReadingPosition: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'none' } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/composables/use-topic-subscriptions.js', () => ({ useTopicSubscriptions: () => ({}) }));
vi.mock('@/components/MkNote.vue', () => ({ default: { props: ['note'], template: '<div>{{ note.id }}</div>' } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<div><slot/></div>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/MkFollowButton.vue', () => ({ default: {} }));
vi.mock('@/pages/kuping-cover.vue', () => ({ default: {} }));
vi.mock('@/utility/interest-directory.js', () => ({ catalogueName: (id: string) => id }));

afterEach(() => {
	cleanup();
	search.mockReset();
});

function mount(filter: SearchFilter, query = '画展', topicFeed = false) {
	return render(SearchResults, {
		props: { query, filter, topicFeed, tab: 'notes', tabs: [{ key: 'notes', title: 'Notes' }] },
		global: { stubs: { MkLoading: true, MkError: true, MkResult: { template: '<div data-testid="empty"/>' }, MkA: true, MkAvatar: true, MkUserName: true, MkAcct: true } },
	});
}

test.each(['media', 'poll'] as const)('requests %s before paging keyword and hashtag matches', async filter => {
	search.mockResolvedValue([{ id: '31' }]);
	const view = mount(filter);
	await view.findByText('31');
	expect(search).toHaveBeenCalledWith('notes/search', expect.objectContaining({ query: '画展', searchMode: filter, limit: 15 }));
	await fireEvent.click(view.getByText(i18n.ts._communitySearch.popular));
	expect(view.emitted('filter')).toEqual([['popular']]);
	view.unmount();
	mount(filter, '#画展');
	expect(search).toHaveBeenLastCalledWith('notes/search-by-tag', expect.objectContaining({ tag: '画展', searchMode: filter, limit: 15 }));
});

test('topic feed keeps the tag scope and popular cursor without a second filter bar', async () => {
	const rows = Array.from({ length: 15 }, (_, index) => ({ id: String(index + 1), searchScore: 4 }));
	search.mockResolvedValueOnce(rows).mockResolvedValueOnce([]);
	const view = mount('popular', '#画展', true);
	await fireEvent.click(await view.findByText(i18n.ts._communitySearch.morePosts));
	expect(view.queryByText(i18n.ts._communitySearch.popular)).toBeNull();
	expect(search).toHaveBeenLastCalledWith('notes/search-by-tag', expect.objectContaining({
		tag: '画展', searchMode: 'popular', untilId: '15', untilScore: 4,
	}));
});

test('continues popular results from the last score and ID without reordering the first page', async () => {
	const rows = Array.from({ length: 15 }, (_, index) => ({
		id: String(index + 1), searchScore: 6, reactionCount: 5, repliesCount: 1, renoteCount: 3,
	}));
	search.mockResolvedValueOnce(rows).mockResolvedValueOnce([{ id: '16' }]);
	const view = mount('popular');
	await fireEvent.click(await view.findByText(i18n.ts._communitySearch.morePosts));
	await view.findByText('16');
	expect(search).toHaveBeenLastCalledWith('notes/search', expect.objectContaining({ searchMode: 'popular', untilId: '15', untilScore: 6 }));
	expect(view.getAllByText(/^\d+$/).map(el => el.textContent)).toEqual([...rows.map(row => row.id), '16']);
});

test('keeps the author, date range and local scope when loading more filtered posts', async () => {
	const constraints = { userId: 'artist', rangeStartAt: 1000, rangeEndAt: 2000 };
	search.mockResolvedValueOnce(Array.from({ length: 15 }, (_, i) => ({ id: String(i + 1) }))).mockResolvedValueOnce([]);
	const view = render(SearchResults, {
		props: { query: '画展', filter: 'media', tab: 'notes', tabs: [{ key: 'notes', title: 'Notes' }], constraints },
		global: { stubs: { MkLoading: true, MkError: true, MkResult: true, MkA: true, MkAvatar: true, MkUserName: true, MkAcct: true } },
	});
	await fireEvent.click(await view.findByText(i18n.ts._communitySearch.morePosts));
	expect(search).toHaveBeenLastCalledWith('notes/search', expect.objectContaining({
		...constraints, host: '.', query: '画展', searchMode: 'media', untilId: '15',
	}));
});

test('combines mixed failures and retries only failed sections without losing successful posts', async () => {
	search.mockRejectedValueOnce(new Error()).mockResolvedValueOnce([{ id: '71' }]).mockRejectedValueOnce(new Error());
	const view = render(SearchResults, {
		props: {
			query: '画展', filter: 'latest', tab: 'all',
			tabs: ['users', 'works', 'notes'].map(key => ({ key, title: key })),
		},
		global: { stubs: { MkLoading: true, MkError: true, MkResult: true, MkA: true } },
	});
	await view.findByText('71');
	const retry = await view.findByText(i18n.ts.retry);
	search.mockResolvedValue([]);
	await fireEvent.click(retry);
	expect(search).toHaveBeenCalledTimes(5);
	expect(search.mock.calls.filter(([path]) => path === 'notes/search')).toHaveLength(1);
	expect(view.queryByText('71')).not.toBeNull();
});

test.each([
	['@alice', ['users/search', 'notes/search']],
	['#画展#', ['hashtags/search', 'notes/search-by-tag', 'works/search']],
	['《画展》', ['users/search', 'hashtags/search', 'notes/search', 'works/search']],
] as const)('directs %s to relevant sections and hides redundant see-all actions', async (query, paths) => {
	search.mockImplementation(async path => path.startsWith('notes/') ? [{ id: '72' }] : []);
	const view = render(SearchResults, {
		props: { query, filter: 'latest', tab: 'all', tabs: ['users', 'topics', 'works', 'notes'].map(key => ({ key, title: key })) },
		global: { stubs: { MkLoading: true, MkError: true, MkResult: true, MkA: true } },
	});
	await view.findByText('72');
	expect(search.mock.calls.map(([path]) => path)).toEqual(paths);
	expect(view.queryByText(i18n.ts._communitySearch.seeAll)).toBeNull();
});
