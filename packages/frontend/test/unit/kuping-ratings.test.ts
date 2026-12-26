/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import Ratings from '@/pages/kuping-ratings.vue';

const { api, confirm, toast, remember } = vi.hoisted(() => ({
	api: vi.fn(), confirm: vi.fn(), toast: vi.fn(), remember: vi.fn(),
}));
vi.mock('@/i.js', () => ({ $i: { id: 'viewer' } }));
vi.mock('@/router.js', () => ({ mainRouter: {}, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/please-login.js', () => ({ pleaseLogin: () => true }));
vi.mock('@/composables/use-work-interest.js', () => ({ rememberWorkStatus: remember }));
vi.mock('@/os.js', () => ({ confirm, toast, alert: vi.fn() }));
vi.mock('@/components/MkNote.vue', () => ({ default: {} }));
vi.mock('@/pages/kuping-cover.vue', () => ({ default: { template: '<span/>' } }));
vi.mock('@/pages/kuping-journal.js', () => ({ openJournal: vi.fn() }));
vi.mock('@/pages/kuping-essays.vue', () => ({ default: { props: ['work', 'order'], methods: { refreshFollowing() {} }, template: '<slot :notes="[]"/>' } }));
vi.mock('@/pages/kuping-interactions.vue', () => ({ default: { template: '<textarea aria-label="reply"/>' } }));
vi.mock('@/pages/kuping-subtitle-list.vue', () => ({ default: {} }));

const kp = i18n.ts._kuping;
const work = { id: 'season-2', title: 'Season 2', category: 'anime', count: 0 } as entities.WorksShowResponse;
const summary = { reviews: [], count: 0 };
const saved = { version: 'v2', status: 'doing', score: 8, review: 'existing', spoiler: true, showcase: true };
const item = { ...saved, work };

function renderWork() {
	return render({
		components: { Ratings },
		data: () => ({ work, visible: true }),
		template: '<button @click="visible = !visible">toggle page</button><KeepAlive><Ratings v-if="visible" :work="work"/></KeepAlive>',
	}, { global: { stubs: {
		MkLoading: true, MkTime: true, MkUserName: true, MkAvatar: true, MkA: true,
		MkError: { template: `<button @click="$emit('retry')">retry reviews</button>` },
		MkButton: { props: { type: { default: 'button' } }, template: '<button :type="type"><slot/></button>' },
	} } });
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

test('failed refresh on return and retry keep paged reviews and an unfinished reply mounted', async () => {
	const first = { reviewId: 'first', user: { id: 'a' }, review: 'one' };
	const second = { reviewId: 'second', user: { id: 'b' }, review: 'two' };
	const page = { ...summary, reviews: [first], more: true };
	api.mockImplementation(async path => path === 'works/library' ? { items: [item] } : page);
	const view = renderWork();
	api.mockResolvedValueOnce({ ...summary, reviews: [first, second], more: false });
	await fireEvent.click(await view.findByText(i18n.ts.showMore));
	await view.findByText('two');
	const reply = view.getAllByLabelText('reply')[1] as HTMLTextAreaElement;
	await fireEvent.update(reply, 'unfinished reply');
	await fireEvent.click(view.getByText('toggle page'));
	api.mockRejectedValueOnce(new Error('offline'));
	await fireEvent.click(view.getByText('toggle page'));
	const retry = await view.findByText('retry reviews');
	expect(view.getAllByLabelText('reply')[1]).toBe(reply);
	api.mockResolvedValueOnce({ ...page, count: 1, average: 8 });
	await fireEvent.click(retry);
	await view.findByText('8.0');
	expect(view.queryByText('retry reviews')).toBeNull();
	expect(view.getAllByLabelText('reply')[1]).toBe(reply);
	expect(reply.value).toBe('unfinished reply');
});

test('public reviews may fail or stall without preventing private interest changes', async () => {
	const reviews = Promise.withResolvers<never>();
	api.mockImplementation((path: string) => {
		if (path === 'works/ratings') return reviews.promise;
		if (path === 'works/library') return { items: [item] };
		return { version: 'v3' };
	});
	const view = renderWork();
	await fireEvent.click(await view.findByText(kp.want));
	expect(api).toHaveBeenCalledWith('works/rate', { ...saved, workId: work.id, status: 'want' }, undefined, expect.anything());
	expect(remember.mock.calls).toEqual([[work.id, 'doing'], [work.id, 'want']]);
	expect(toast).toHaveBeenCalledOnce();
	reviews.reject(new Error('unavailable'));
	const retry = await view.findByText('retry reviews');
	api.mockResolvedValueOnce(summary);
	await fireEvent.click(retry);
	await view.findByText(kp.noReviews);
	expect(api.mock.calls.filter(([path]) => path === 'works/library')).toHaveLength(1);
	expect(view.getByText(kp.want).getAttribute('aria-pressed')).toBe('true');
});

test('a failed library read still shows reviews but never writes from an unknown version', async () => {
	api.mockImplementation(async (path: string) => {
		if (path === 'works/library') throw new Error('unavailable');
		return summary;
	});
	const view = renderWork();
	await view.findByText(kp.noReviews);
	expect(view.getByText(kp.writeShortReview).hasAttribute('disabled')).toBe(true);
	expect(view.queryByText(kp.want)).toBeNull();
	expect(remember).not.toHaveBeenCalled();
	api.mockResolvedValueOnce({ items: [item] });
	await fireEvent.click(view.getByText(i18n.ts.retry));
	expect((await view.findByText(kp.doing)).getAttribute('aria-pressed')).toBe('true');
	expect(api.mock.calls.map(([path]) => path)).toEqual(['works/library', 'works/ratings', 'works/library']);
});

test('a record for another season never prefills or authorizes a write', async () => {
	api.mockResolvedValueOnce({ items: [{ ...item, work: { id: 'season-1' } }] }).mockResolvedValueOnce(summary);
	const view = renderWork();
	await view.findByRole('alert');
	expect(remember).not.toHaveBeenCalled();
	expect(view.queryByText(kp.want)).toBeNull();
	expect(view.getByText(kp.writeShortReview).hasAttribute('disabled')).toBe(true);
});

test('updating interest mid-edit persists only the original review and advances the draft version', async () => {
	api.mockResolvedValueOnce({ items: [item] }).mockResolvedValueOnce(summary)
		.mockResolvedValueOnce({ version: 'v3' }).mockResolvedValueOnce({ version: 'v4' }).mockResolvedValueOnce(summary);
	const view = renderWork();
	await fireEvent.click(await view.findByText(kp.writeShortReview));
	await fireEvent.update(view.getByRole('textbox'), 'next');
	await fireEvent.click(view.getByText(kp.want));
	await waitFor(() => expect(view.getByText(i18n.ts.save).hasAttribute('disabled')).toBe(false));
	await fireEvent.click(view.getByText(i18n.ts.save));
	expect(api.mock.calls.filter(([path]) => path === 'works/rate').map(([, body]) => body)).toEqual([
		{ ...saved, workId: work.id, status: 'want' },
		{ ...saved, workId: work.id, status: 'want', version: 'v3', review: 'next' },
	]);
	expect(confirm).not.toHaveBeenCalled();
});

test('score alone uses save and first write passes an explicit null version', async () => {
	api.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce(summary)
		.mockResolvedValueOnce({ version: 'v1', reviewId: null }).mockResolvedValueOnce({ ...summary, count: 1, average: 7 });
	const view = renderWork();
	await fireEvent.click(await view.findByText(kp.rate));
	await fireEvent.click(view.getByRole('radio', { name: '7' }));
	await fireEvent.click(view.getByText(i18n.ts.save));
	await waitFor(() => expect(view.queryByRole('textbox')).toBeNull());
	expect(api).toHaveBeenCalledWith('works/rate', expect.objectContaining({
		workId: work.id, status: 'none', version: null, score: 7, review: '',
	}), undefined, expect.anything());
	expect(remember).toHaveBeenLastCalledWith(work.id, 'none');
});

test.each([{ code: 'RATING_CHANGED' }, new DOMException('timeout', 'TimeoutError')])('an uncertain write keeps drafts, checks the stored record and protects concurrent changes (%j)', async err => {
	api.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce(summary)
		.mockRejectedValueOnce(err).mockResolvedValueOnce({ items: [item] }).mockResolvedValueOnce(summary);
	const view = renderWork();
	await fireEvent.click(await view.findByText(kp.rate));
	await fireEvent.update(view.getByRole('textbox'), 'my draft');
	await fireEvent.click(view.getByText(kp.publishReview));
	expect((await view.findByRole('alert')).textContent).toContain(i18n.ts.reload);
	expect(view.getByText(kp.publishReview).hasAttribute('disabled')).toBe(true);
	await fireEvent.click(view.getByText(i18n.ts.reload));
	await view.findByText(/existing/);
	expect((view.getByRole('textbox') as HTMLTextAreaElement).value).toBe('my draft');
	confirm.mockResolvedValueOnce({ canceled: true });
	await fireEvent.click(view.getByText(i18n.ts.save));
	expect(confirm).toHaveBeenCalledWith({ type: 'warning', text: i18n.ts.overwriteContentConfirm });
	expect(api.mock.calls.filter(([path]) => path === 'works/rate')).toHaveLength(1);
});
