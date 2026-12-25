/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { misskeyApi } from '@/utility/misskey-api.js';

vi.mock('@@/js/config.js', () => ({ apiUrl: '/api', lang: 'zh-CN' }));
vi.mock('@/i.js', () => ({ $i: null }));

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test('stalled favorite writes abort once without replay and allow a later manual request', async () => {
	vi.useFakeTimers();
	const fetch = vi.fn().mockImplementationOnce((_url, { signal }) =>
		new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('timeout')))),
	).mockResolvedValueOnce(new Response(null, { status: 204 }));
	vi.stubGlobal('fetch', fetch);
	const failed = expect(misskeyApi('notes/favorites/create', { noteId: 'first' })).rejects.toThrow('timeout');
	await vi.advanceTimersByTimeAsync(30000);
	await failed;
	expect(fetch).toHaveBeenCalledOnce();
	await misskeyApi('notes/favorites/create', { noteId: 'first' });
	expect(fetch).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(1);
	expect(vi.getTimerCount()).toBe(0);
});

test('rejects an unconfirmed scheduled post and respects an explicit cancellation signal', async () => {
	const controller = new AbortController();
	const fetch = vi.fn().mockResolvedValueOnce(Response.json({ createdDraft: { id: 'draft', revision: 1, isActuallyScheduled: false } }))
		.mockResolvedValueOnce(Response.json({ createdDraft: { id: 'draft', revision: 1, isActuallyScheduled: true } }));
	vi.stubGlobal('fetch', fetch);
	const payload = { text: 'test', isActuallyScheduled: true, scheduledAt: Date.now() + 3600000 };
	await expect(misskeyApi('notes/drafts/create', payload, undefined, controller.signal)).rejects.toThrow('Invalid draft response');
	expect(fetch.mock.calls[0][1].signal).toBe(controller.signal);
	expect(fetch).toHaveBeenCalledOnce();
	await expect(misskeyApi('notes/drafts/create', payload)).resolves.toMatchObject({ createdDraft: { id: 'draft' } });
});
