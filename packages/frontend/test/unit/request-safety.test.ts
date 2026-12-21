/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';

vi.mock('@/i.js', () => ({ $i: { token: 'session' } }));

afterEach(() => vi.restoreAllMocks());

test('does not attach credentials to caller-owned objects across requests', async () => {
	const fetch = vi.spyOn(window, 'fetch').mockImplementation(async () => new Response(null, { status: 204 }));
	const input = Object.freeze({ limit: 1 });
	await misskeyApi('notes/local-timeline', input);
	await misskeyApi('notes/local-timeline', input, null);
	await misskeyApi('notes/local-timeline', input, 'selected');
	expect(fetch.mock.calls.map(([, options]) => JSON.parse(String(options?.body)).i)).toEqual(['session', null, 'selected']);
	expect(input).toEqual({ limit: 1 });
});

test('a malformed server error never resolves as a successful write or triggers a replay', async () => {
	const fetch = vi.spyOn(window, 'fetch').mockImplementation(async () => new Response('{}', { status: 503 }));
	await expect(misskeyApi('notes/create', { text: 'test' })).rejects.toThrow('HTTP 503');
	await expect(misskeyApiGet('emojis')).rejects.toThrow('HTTP 503');
	expect(fetch).toHaveBeenCalledTimes(2);
});

test('authenticated reads use the header and never cache account data or put a token in the URL', async () => {
	const fetch = vi.spyOn(window, 'fetch').mockImplementation(async () => new Response('[]'));
	await misskeyApiGet('hashtags/trend');
	const [url, request] = fetch.mock.calls[0];
	expect(String(url)).not.toContain('session');
	expect(request).toMatchObject({ cache: 'no-store', headers: { Authorization: 'Bearer session' } });
});
