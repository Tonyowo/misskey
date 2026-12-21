/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import * as mfm from 'mfm-js';
import { host } from '@@/js/config.js';
import { lookupMention, withoutReplyMention } from '@/utility/comment-mentions.js';
import { misskeyApi } from '@/utility/misskey-api.js';

vi.mock('@@/js/config.js', () => ({ host: 'wowcool.moe' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

function display(text: string, authorHost: string | null = null) {
	const nodes = mfm.parse(text);
	const result = withoutReplyMention(nodes, authorHost, { username: 'bob', host: null });
	expect(nodes).toEqual(mfm.parse(text));
	return mfm.toString(result);
}

test('only suppress the leading reply target in the same domain', () => {
	expect(display('@bob')).toBe('');
	expect(display('@bob：')).toBe('');
	expect(display('@BOB：你好 @bob')).toBe('你好 @bob');
	expect(display('@bob @alice 你好')).toBe('@alice 你好');
	expect(display('@bob@' + host + ' 你好', 'else.example')).toBe('你好');
	for (const text of ['@bob@else.example 你好', '@bobby 你好', '你好 @bob', '`@bob`']) {
		expect(display(text)).toBe(text);
	}
	expect(display('@bob 你好', 'else.example')).toBe('@bob 你好');
});

test('batch by ID, handle unordered responses and allow retry after failure', async () => {
	const api = vi.mocked(misskeyApi);
	api.mockRejectedValueOnce(new Error('offline'));
	expect(await lookupMention('1')).toBeUndefined();
	api.mockResolvedValueOnce([{ id: '2', username: 'bob', host: null, name: '小夏' }] as never);
	const result = await Promise.all(['1', '2', '2'].map(lookupMention));
	expect(api).toHaveBeenCalledTimes(2);
	expect(result.map(user => user?.name)).toEqual([undefined, '小夏', '小夏']);
});
