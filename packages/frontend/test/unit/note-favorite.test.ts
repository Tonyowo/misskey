/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import MkFavoriteIcon from '@/components/MkFavoriteIcon.vue';
import { changeFavorite, useNoteFavorite, vObserveFavorite } from '@/composables/use-note-favorite.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn(), emit: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: mocks.emit } }));
vi.mock('@/os.js', () => ({ toast: mocks.toast, alert: mocks.alert }));

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

describe('private favorites', () => {
	test('does not query each rendered note and shares pending state and results', async () => {
		const card = useNoteFavorite('first');
		const detail = useNoteFavorite('first');
		expect(mocks.api).not.toHaveBeenCalled();
		mocks.api.mockResolvedValueOnce({ isFavorited: false });
		const task = card.saveNote();
		expect(detail.saving.value).toBe(true);
		await Promise.all([task, detail.saveNote()]);
		expect(mocks.api).toHaveBeenCalledTimes(2);
		expect(mocks.api).toHaveBeenLastCalledWith('notes/favorites/create', { noteId: 'first' });
		expect(mocks.emit).toHaveBeenCalledWith('favoriteChanged', 'first', true);
		expect(detail.saved.value).toBe(true);
		expect(card.saving.value).toBe(false);
	});

	test('removes a pre-existing favorite and lets the reader undo without opening a dialog', async () => {
		const card = useNoteFavorite('second');
		mocks.api.mockResolvedValue({ isFavorited: true });
		await card.saveNote();
		expect(mocks.api).toHaveBeenLastCalledWith('notes/favorites/delete', { noteId: 'second' });
		expect(card.saved.value).toBe(false);
		await mocks.toast.mock.calls[0][1].run();
		expect(mocks.api).toHaveBeenLastCalledWith('notes/favorites/create', { noteId: 'second' });
		expect(card.saved.value).toBe(true);
	});

	test('never marks a failed save as successful', async () => {
		const card = useNoteFavorite('third');
		mocks.api.mockResolvedValueOnce({ isFavorited: false }).mockRejectedValueOnce(new Error('offline'));
		await card.saveNote();
		expect(card.saving.value).toBe(false);
		expect(card.saved.value).toBeUndefined();
		expect(mocks.alert).toHaveBeenCalled();
		expect(mocks.emit).not.toHaveBeenCalled();
	});
});

test('batches duplicate cards, bounds requests and ignores status responses older than a write', async () => {
	vi.useFakeTimers();
	vi.stubGlobal('IntersectionObserver', undefined);
	const slow = Promise.withResolvers<string[]>();
	mocks.api.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(['card-100']);
	const ids = Array.from({ length: 101 }, (_, index) => 'card-' + index);
	const view = render({
		directives: { observeFavorite: vObserveFavorite },
		setup: () => ({ ids: [...ids, ids[0]] }),
		template: '<button v-for="(id, index) in ids" :key="index" v-observe-favorite="id"/>',
	});
	await vi.advanceTimersByTimeAsync(100);
	expect(mocks.api.mock.calls).toEqual([
		['notes/favorites/statuses', { noteIds: ids.slice(0, 100) }],
		['notes/favorites/statuses', { noteIds: ids.slice(100) }],
	]);
	expect(useNoteFavorite(ids[100]).saved.value).toBe(true);
	await changeFavorite(ids[0], true);
	slow.resolve([]);
	await slow.promise;
	expect(useNoteFavorite(ids[0]).saved.value).toBe(true);
	expect(useNoteFavorite(ids[1]).saved.value).toBe(false);
	view.unmount();
	window.dispatchEvent(new Event('focus'));
	await vi.advanceTimersByTimeAsync(61000);
	expect(mocks.api).toHaveBeenCalledTimes(3);
});

test('treats a matching concurrent save as success and emits one update', async () => {
	const card = useNoteFavorite('concurrent');
	mocks.api.mockRejectedValueOnce({ code: 'ALREADY_FAVORITED' });
	await changeFavorite('concurrent', true);
	expect(card.saved.value).toBe(true);
	expect(mocks.alert).not.toHaveBeenCalled();
	expect(mocks.emit).toHaveBeenCalledTimes(1);
});

test('the same bookmark outline survives pending, saved and unsaved status updates', async () => {
	const view = render(MkFavoriteIcon, { props: { saved: undefined } });
	const outline = view.container.querySelector('path');
	const shape = outline?.getAttribute('d');
	expect(shape).toBeTruthy();
	for (const saved of [false, true, undefined, false]) {
		await view.rerender({ saved });
		expect(view.container.querySelector('path')).toBe(outline);
		expect(outline?.getAttribute('d')).toBe(shape);
		expect(view.container.querySelector('svg')?.getAttribute('fill')).toBe(saved ? 'currentColor' : 'none');
	}
});

test('reuses recent checks across scroll remounts but refreshes on focus and expiry', async () => {
	vi.useFakeTimers();
	vi.stubGlobal('IntersectionObserver', undefined);
	mocks.api.mockResolvedValue([]);
	const mount = () => render({
		directives: { observeFavorite: vObserveFavorite },
		template: `<button v-observe-favorite="'scroll'"/>`,
	});
	const first = mount();
	await vi.advanceTimersByTimeAsync(100);
	first.unmount();
	const next = mount();
	await vi.advanceTimersByTimeAsync(100);
	expect(mocks.api).toHaveBeenCalledTimes(1);
	window.dispatchEvent(new Event('focus'));
	await vi.advanceTimersByTimeAsync(100);
	expect(mocks.api).toHaveBeenCalledTimes(2);
	next.unmount();
	await vi.advanceTimersByTimeAsync(16000);
	mount();
	await vi.advanceTimersByTimeAsync(100);
	expect(mocks.api).toHaveBeenCalledTimes(3);
});
