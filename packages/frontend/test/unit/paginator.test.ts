/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { afterEach, expect, test, vi } from 'vitest';
import { computed, defineComponent, h, KeepAlive, nextTick, ref } from 'vue';
import type { DirectiveBinding } from 'vue';
import type { MisskeyEntity } from '@/utility/paginator.js';
import MkPagination from '@/components/MkPagination.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { Paginator } from '@/utility/paginator.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {}, r: { enableInfiniteScroll: { value: true } } } }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/components/MkPaginationControl.vue', () => ({ default: {} }));
vi.mock('@/components/MkPullToRefresh.vue', () => ({ default: {} }));
vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return {
		default: defineComponent({
			setup: (_, { slots }) => () => h('button', slots.default?.()),
		}),
	};
});

const api = vi.mocked(misskeyApi);
const rateLimitError = { status: 429, code: 'RATE_LIMIT_EXCEEDED' };

function page(id: string): MisskeyEntity[] {
	return [{ id, createdAt: '2026-01-01T00:00:00Z' }];
}

afterEach(() => {
	cleanup();
	api.mockReset();
});

test.each(['newest', 'oldest'] as const)('MkPagination ignores a queued appearance callback after 429 and resumes after a manual retry (%s first)', async (order) => {
	api.mockResolvedValueOnce(page('04')).mockRejectedValueOnce(rateLimitError).mockResolvedValueOnce(page('03')).mockResolvedValueOnce(page('02'));
	const paginator = new Paginator('notes/search-by-tag', { order, params: { tag: 'test' } });
	const appear = vi.fn<(_element: HTMLElement, binding: DirectiveBinding<(() => void) | null>) => void>();
	const view = render(MkPagination, {
		props: { paginator, direction: order === 'oldest' ? 'up' : 'down' },
		global: {
			directives: { appear: { mounted: appear } },
			stubs: { MkLoading: true, MkError: true, MkResult: true },
		},
	});

	await view.findByRole('button');
	const loadOnAppear = appear.mock.lastCall?.[1].value;
	expect(loadOnAppear).toBeTypeOf('function');
	loadOnAppear?.();

	await waitFor(() => {
		expect(paginator.fetchOlderFailed.value).toBe(true);
		expect(appear.mock.lastCall?.[1].value).toBeNull();
	});
	// The throttled directive can still invoke the callback from the unmounted button.
	loadOnAppear?.();
	expect(api).toHaveBeenCalledTimes(2);
	await fireEvent.click(view.getByRole('button'));

	await waitFor(() => {
		expect(paginator.fetchOlderFailed.value).toBe(false);
		expect(appear.mock.lastCall?.[1].value).toBeTypeOf('function');
	});
	expect(api).toHaveBeenNthCalledWith(3, 'notes/search-by-tag', expect.objectContaining({ untilId: '04' }), undefined, expect.any(AbortSignal));
	appear.mock.lastCall?.[1].value?.();
	await waitFor(() => expect(paginator.items.value.map(item => item.id)).toEqual(
		order === 'oldest' ? ['02', '03', '04'] : ['04', '03', '02'],
	));
	expect(api).toHaveBeenNthCalledWith(4, 'notes/search-by-tag', expect.objectContaining({ untilId: '03' }), undefined, expect.any(AbortSignal));
});

test.each([
	{ method: 'fetchOlder', direction: 'older', loading: 'fetchingOlder', canFetch: 'canFetchOlder' },
	{ method: 'fetchNewer', direction: 'newer', loading: 'fetchingNewer', canFetch: 'canFetchNewer' },
] as const)('ignores a previous tab’s late 429 from $method', async ({ method, direction, loading, canFetch }) => {
	const tag = ref('old');
	const paginator = new Paginator('notes/search-by-tag', {
		computedParams: computed(() => ({ tag: tag.value })),
		initialDirection: direction,
	});
	const previousPage = Promise.withResolvers<MisskeyEntity[]>();
	const currentPage = Promise.withResolvers<MisskeyEntity[]>();
	api.mockResolvedValueOnce(page('02')).mockReturnValueOnce(previousPage.promise)
		.mockResolvedValueOnce(page('04')).mockReturnValueOnce(currentPage.promise);
	await paginator.init();
	const previousFetch = paginator[method]();

	tag.value = 'new';
	await paginator.reload();
	expect(paginator[loading].value).toBe(false);
	const currentFetch = paginator[method]();
	expect(api).toHaveBeenNthCalledWith(4, 'notes/search-by-tag', expect.objectContaining({ tag: 'new' }), undefined, expect.any(AbortSignal));

	previousPage.reject(rateLimitError);
	await previousFetch;
	expect(paginator.fetchOlderFailed.value).toBe(false);
	expect(paginator[loading].value).toBe(true);
	expect(paginator[canFetch].value).toBe(true);
	expect(paginator.items.value).toEqual(page('04'));

	currentPage.resolve(page(direction === 'older' ? '03' : '05'));
	await currentFetch;
	expect(paginator[loading].value).toBe(false);
	expect(paginator.items.value.map(item => item.id)).toEqual(direction === 'older' ? ['04', '03'] : ['05', '04']);
});

test.each(['fetchOlder', 'fetchNewer'] as const)('ignores a successful %s response from a previous tab', async (method) => {
	const paginator = new Paginator('notes/search-by-tag', { params: { tag: 'test' } });
	const previousPage = Promise.withResolvers<MisskeyEntity[]>();
	api.mockResolvedValueOnce(page('02')).mockReturnValueOnce(previousPage.promise).mockResolvedValueOnce(page('04'));
	await paginator.init();
	const previousFetch = method === 'fetchNewer' ? paginator.fetchNewer({ toQueue: true }) : paginator.fetchOlder();
	await paginator.reload();

	previousPage.resolve(page('03'));
	await previousFetch;
	expect(paginator.items.value).toEqual(page('04'));
	expect(paginator.queuedAheadItemsCount.value).toBe(0);
});

test.each(['resolve', 'reject'] as const)('ignores a stale init when the previous request completes with %s', async (settle) => {
	const paginator = new Paginator('notes/search-by-tag', { params: { tag: 'test' } });
	const previousPage = Promise.withResolvers<MisskeyEntity[]>();
	const currentPage = Promise.withResolvers<MisskeyEntity[]>();
	api.mockReturnValueOnce(previousPage.promise).mockReturnValueOnce(currentPage.promise);
	const previousInit = paginator.init();
	const currentInit = paginator.reload();

	if (settle === 'resolve') {
		previousPage.resolve(page('02'));
	} else {
		previousPage.reject(rateLimitError);
	}
	await previousInit;
	expect(paginator.fetching.value).toBe(true);
	expect(paginator.error.value).toBe(false);
	expect(paginator.items.value).toEqual([]);

	currentPage.resolve(page('04'));
	await currentInit;
	expect(paginator.fetching.value).toBe(false);
	expect(paginator.items.value).toEqual(page('04'));
});

test('a larger restore batch leaves regular paging and its cursor intact', async () => {
	api.mockResolvedValueOnce(page('04')).mockResolvedValueOnce(page('03')).mockResolvedValueOnce(page('02'));
	const paginator = new Paginator('notes/local-timeline', {});
	await paginator.init();
	await paginator.fetchOlderBatch(100);
	await paginator.fetchOlder();
	expect(api.mock.calls[1][1]).toMatchObject({ untilId: '04', limit: 100 });
	expect(api.mock.calls[2][1]).toMatchObject({ untilId: '03', limit: 30 });
});

test('retries newer posts from the same cursor after a failure and blocks duplicate requests', async () => {
	const paginator = new Paginator('notes/search-by-tag', { params: { tag: 'test' }, initialDirection: 'newer' });
	api.mockResolvedValueOnce(page('01')).mockRejectedValueOnce(rateLimitError).mockResolvedValueOnce(page('02'));
	await paginator.init();
	await Promise.all([paginator.fetchNewer(), paginator.fetchNewer()]);
	expect(api).toHaveBeenCalledTimes(2);
	expect(paginator.fetchNewerFailed.value).toBe(true);
	expect(paginator.canFetchNewer.value).toBe(true);
	expect(paginator.items.value.map(item => item.id)).toEqual(['01']);
	await paginator.fetchNewer();
	expect(api).toHaveBeenLastCalledWith('notes/search-by-tag', expect.objectContaining({ sinceId: '01' }), undefined, expect.any(AbortSignal));
	expect(paginator.fetchNewerFailed.value).toBe(false);
	expect(paginator.items.value.map(item => item.id)).toEqual(['02', '01']);
});

test.each(['notes/timeline', 'notes/local-timeline'] as const)('repairs gaps before a live event without repeating deleted or streamed notes (%s)', async endpoint => {
	const feed = new Paginator(endpoint, { computedParams: computed(() => ({ withRenotes: false })) });
	const response = Promise.withResolvers<MisskeyEntity[]>();
	api.mockResolvedValueOnce(page('01')).mockRejectedValueOnce(rateLimitError).mockReturnValueOnce(response.promise);
	await feed.init();
	const live = page('05')[0] as typeof feed.items.value[number];
	expect(feed.enqueue(live)).toBe(true);
	expect(feed.enqueue(live)).toBe(false);
	expect(feed.countQueued(row => row.id === '05')).toBe(1);
	expect(feed.countQueued(row => row.id !== '05')).toBe(0);
	feed.releaseQueue(true);
	await feed.fetchNewer({ timeline: true });
	expect(feed.fetchNewerFailed.value).toBe(true);
	const sync = feed.fetchNewer({ timeline: true });
	expect(api.mock.calls[2][1]).toMatchObject({ sinceId: '01', withRenotes: false });
	feed.enqueue(page('04')[0] as typeof feed.items.value[number]);
	feed.removeItem('03');
	response.resolve(['02', '03', '04', '05'].flatMap(page));
	await sync;
	expect(feed.queuedAheadItemsCount.value).toBe(2);
	expect(feed.items.value.map(n => n.id)).toEqual(['05', '01']);
	feed.releaseQueue(true);
	expect(feed.items.value.map(n => n.id)).toEqual(['05', '04', '02', '01']);
});

test('a full catch-up window rebases on the latest page and discards stale older pagination', async () => {
	const feed = new Paginator('notes/local-timeline', {});
	const older = Promise.withResolvers<MisskeyEntity[]>();
	const rows = Array.from({ length: 100 }, (_, i) => page(String(i + 100))[0]);
	api.mockResolvedValueOnce(page('099')).mockReturnValueOnce(older.promise).mockResolvedValueOnce(rows)
		.mockResolvedValueOnce([...page('200'), ...rows.toReversed().slice(0, 99)]);
	await feed.init();
	const loading = feed.fetchOlder();
	await feed.fetchNewer({ timeline: true });
	expect(api.mock.calls[3][1]).toMatchObject({ sinceId: undefined });
	feed.releaseQueue(true);
	older.resolve(page('098'));
	await loading;
	expect(feed.items.value).toHaveLength(30);
	expect(feed.items.value.at(-1)?.id).toBe('171');
	expect(feed.canFetchOlder.value).toBe(true);
});

test('automatic updates respect writing, modal overlays and visible expanded posts only', async () => {
	const { canInsert } = await import('@/composables/use-live-feed.js');
	const { visibleModals } = await import('@/utility/feedback.js');
	const root = window.document.createElement('div');
	const expanded = window.document.createElement('div');
	const editor = window.document.createElement('textarea');
	expanded.dataset.expandedNote = 'true';
	window.document.body.append(root);
	root.append(expanded, editor);
	try {
		expect(canInsert(root)).toBe(true);
		editor.focus();
		expect(canInsert(root)).toBe(false);
		editor.blur();
		visibleModals.value++;
		expect(canInsert(root)).toBe(false);
		visibleModals.value--;
		expanded.getBoundingClientRect = () => new DOMRect(0, 100, 200, 300);
		expect(canInsert(root)).toBe(false);
		expanded.getBoundingClientRect = () => new DOMRect(0, 2000, 200, 300);
		expect(canInsert(root)).toBe(true);
	} finally {
		visibleModals.value = 0;
		root.remove();
	}
});

test('a brief live timeline visit skips duplicate requests but recovers on reconnect and long absences', async () => {
	const { useLiveFeed } = await import('@/composables/use-live-feed.js');
	const feed = new Paginator('notes/local-timeline', {});
	feed.fetching.value = false;
	const fetch = vi.spyOn(feed, 'fetchNewer').mockResolvedValue(undefined);
	const stream = { state: 'connected', on: vi.fn(), off: vi.fn() };
	const shown = ref(true);
	const timeline = defineComponent({
		setup() {
			const root = ref<HTMLElement | null>(null);
			useLiveFeed(root, feed, stream as unknown as Parameters<typeof useLiveFeed>[2], 10000);
			return () => h('div', { ref: root });
		},
	});
	const toggle = async () => {
		shown.value = !shown.value;
		await nextTick();
	};
	vi.useFakeTimers();
	try {
		render(defineComponent({ setup: () => () => h(KeepAlive, () => shown.value ? h(timeline) : null) }));
		await toggle();
		await toggle();
		await vi.advanceTimersByTimeAsync(500);
		expect(fetch).not.toHaveBeenCalled();
		await toggle();
		stream.on.mock.calls[0][1]();
		await toggle();
		await vi.advanceTimersByTimeAsync(500);
		expect(fetch).toHaveBeenCalledTimes(1);
		await toggle();
		await vi.advanceTimersByTimeAsync(11000);
		await toggle();
		await vi.advanceTimersByTimeAsync(500);
		expect(fetch).toHaveBeenCalledTimes(2);
		window.dispatchEvent(new Event('pageshow'));
		await vi.advanceTimersByTimeAsync(500);
		expect(fetch).toHaveBeenCalledTimes(2);
		window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
		window.dispatchEvent(new Event('online'));
		await vi.advanceTimersByTimeAsync(500);
		expect(fetch).toHaveBeenCalledTimes(3);
	} finally {
		cleanup();
		vi.useRealTimers();
	}
});

test('returning readers can request a complete first page without changing normal loads', async () => {
	const feed = new Paginator('notes/timeline', {});
	api.mockResolvedValueOnce(page('01')).mockResolvedValueOnce(page('02'));
	await feed.init({ allowPartial: false });
	expect(api.mock.calls[0][1]).toMatchObject({ allowPartial: false });
	await feed.init();
	expect(api.mock.calls[1][1]).toMatchObject({ allowPartial: true });
});

test.each(['oldest', 'newest'] as const)('ranked galleries use the last visible item as the next cursor (%s)', async order => {
	const paginator = new Paginator('users/gallery/posts', { order, limit: 3, canFetchDetection: 'limit', initialDirection: order === 'oldest' ? 'newer' : 'older', ranked: true, params: { userId: 'author' } });
	api.mockResolvedValueOnce([...page('02'), ...page('06'), ...page('04')]).mockResolvedValueOnce(page('03'));
	await paginator.init();
	expect((order === 'oldest' ? paginator.canFetchNewer : paginator.canFetchOlder).value).toBe(true);
	if (order === 'oldest') await paginator.fetchNewer();
	else await paginator.fetchOlder();
	expect(api.mock.calls[1][1]).toMatchObject(order === 'oldest' ? { sinceId: '04' } : { untilId: '04' });
});

test('manual refresh keeps posts on failure and reconciles deletions and incoming posts on success', async () => {
	const feed = new Paginator('notes/local-timeline', {});
	api.mockResolvedValueOnce(page('02')).mockRejectedValueOnce(rateLimitError).mockResolvedValueOnce([...page('03'), ...page('01')]);
	await feed.init();
	await feed.init({ keepUntilSuccess: true });
	expect(feed.items.value).toEqual(page('02'));
	expect(feed.error.value).toBe(false);
	expect(feed.fetchNewerFailed.value).toBe(true);
	const refresh = feed.init({ keepUntilSuccess: true });
	expect(feed.items.value).toEqual(page('02'));
	feed.removeItem('01');
	feed.enqueue(page('04')[0] as typeof feed.items.value[number]);
	await refresh;
	feed.releaseQueue(true);
	expect(feed.items.value.map(row => row.id)).toEqual(['04', '03']);
	expect(feed.fetchNewerFailed.value).toBe(false);
});

test('a stalled page releases its lock and keeps the cursor for manual retry', async () => {
	vi.useFakeTimers();
	try {
		const feed = new Paginator('notes/local-timeline', {});
		api.mockResolvedValueOnce(page('02')).mockImplementationOnce((_endpoint, _params, _token, signal) =>
			new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new Error('timeout')))),
		).mockResolvedValueOnce(page('01'));
		await feed.init();
		const pending = feed.fetchOlder();
		await feed.fetchOlder();
		expect(api).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(20000);
		await pending;
		expect(feed.fetchingOlder.value).toBe(false);
		expect(feed.fetchOlderFailed.value).toBe(true);
		await feed.fetchOlder();
		expect(api.mock.calls[2][1]).toMatchObject({ untilId: '02' });
		expect(feed.items.value.map(row => row.id)).toEqual(['02', '01']);
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		vi.useRealTimers();
	}
});

test('reload cancels obsolete reads and invalid responses do not replace existing rows', async () => {
	const feed = new Paginator('notes/local-timeline', {});
	const late = Promise.withResolvers<MisskeyEntity[]>();
	api.mockReturnValueOnce(late.promise).mockResolvedValueOnce(page('02')).mockResolvedValueOnce([null]);
	const first = feed.init();
	await feed.reload();
	expect(api.mock.calls[0][3]?.aborted).toBe(true);
	late.resolve(page('01'));
	await first;
	await feed.init({ keepUntilSuccess: true });
	expect(feed.items.value.map(row => row.id)).toEqual(['02']);
	expect(feed.fetchNewerFailed.value).toBe(true);
	expect(feed.fetching.value).toBe(false);
});
