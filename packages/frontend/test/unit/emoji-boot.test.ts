/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, nextTick } from 'vue';
import { expect, test, vi } from 'vitest';
import { addCustomEmoji, customEmojisMap, fetchCustomEmojis, getCustomEmojiTags, removeCustomEmojis, updateCustomEmojis } from '@/custom-emojis.js';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApiGet: request }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(), set: vi.fn() }));

test('late catalogue refreshes rendered emoji and preserves live edits', async () => {
	const emoji = (name: string) => ({ name, url: name, category: null, aliases: [name] });
	addCustomEmoji(emoji('old'));
	addCustomEmoji(emoji('edited'));
	const url = computed(() => customEmojisMap.get('late')?.url);
	await nextTick();
	expect(url.value).toBeUndefined();
	expect(getCustomEmojiTags()).toContain('old');
	request.mockResolvedValue({ emojis: ['late', 'old', 'edited'].map(emoji) });
	const loading = fetchCustomEmojis();
	removeCustomEmojis([emoji('old')]);
	updateCustomEmojis([{ ...emoji('edited'), url: 'changed' }]);
	addCustomEmoji(emoji('new'));
	await loading;
	await nextTick();
	expect(url.value).toBe('late');
	expect(customEmojisMap.get('edited')?.url).toBe('changed');
	expect(getCustomEmojiTags().sort()).toEqual(['edited', 'late', 'new']);
});
