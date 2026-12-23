/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { moveItem, useCreatorSession } from '@/pages/creator-session.js';

afterEach(() => vi.unstubAllGlobals());

test('cover moves preserve the other images and out-of-bounds moves are ignored', () => {
	const photos = ['a', 'b', 'c'];
	expect(moveItem(photos, 2, 0)).toEqual(['c', 'a', 'b']);
	expect(moveItem(photos, 0, 2)).toEqual(['b', 'c', 'a']);
	expect(moveItem(photos, -1, 0)).toEqual(photos);
	expect(moveItem(photos, 2, 3)).toEqual(photos);
	expect(photos).toEqual(['a', 'b', 'c']);
});

test('tab drafts are isolated by author and editor and can be cleared after publishing', async () => {
	const store = new Map<string, string>();
	vi.stubGlobal('sessionStorage', { setItem: store.set.bind(store), getItem: store.get.bind(store), removeItem: store.delete.bind(store) });
	const scope = effectScope();
	const blocks = ref([{ text: '' }]);
	const restore = vi.fn();
	const draft = scope.run(() => useCreatorSession('a', 'article', () => blocks.value, restore))!;
	blocks.value[0].text = '竹林';
	await nextTick();
	expect(draft.status.value).toBe('saved');
	scope.run(() => {
		useCreatorSession('b', 'article', () => [], restore);
		useCreatorSession('a', 'gallery', () => [], restore);
		useCreatorSession(undefined, 'article', () => [], restore);
		expect(restore).not.toHaveBeenCalled();
		useCreatorSession('a', 'article', () => [], restore);
		expect(restore).toHaveBeenCalledWith([{ text: '竹林' }]);
	});
	draft.clear();
	expect(store.size).toBe(0);
	scope.stop();
});

test('storage failure leaves the active document intact', async () => {
	vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => { throw new Error(); } });
	const text = ref('');
	const scope = effectScope();
	const draft = scope.run(() => useCreatorSession('a', 'gallery', () => text.value, vi.fn()))!;
	text.value = '作品';
	await nextTick();
	expect(draft.status.value).toBe('failed');
	expect(text.value).toBe('作品');
	scope.stop();
});
