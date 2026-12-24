/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { discussionLabel, discussionPost, pastedNoteId } from '@/utility/discussion-post.js';
import { appendTopics } from '@/utility/community-content.js';

vi.mock('@/i18n.js', () => ({
	i18n: {
		ts: { _portfolio: { spoiler: '含有剧透' } },
		tsx: { _watchlist: { episode: ({ n }: { n: number }) => '第 ' + n + ' 集' } },
	},
}));

test('episode chips keep the canonical post, warning and account-specific draft key', () => {
	const tag = '星海旅人_ep6';
	const initial = discussionPost(tag, 'a', '星海旅人', 6);
	expect(initial).not.toHaveProperty('initialText');
	expect(initial.initialCw).toBe('第 6 集 · 含有剧透');
	expect(discussionLabel(tag)).toBe('星海旅人 · 第 6 集');
	expect(appendTopics('讨论', initial.initialHashtags)).toBe('讨论 #星海旅人 #星海旅人_ep6');
	expect(initial.localDraftKey).toBe('topic:' + encodeURIComponent(tag) + ':a');
	expect(initial.localDraftKey).not.toBe(discussionPost(tag, 'b').localDraftKey);
	expect(initial.localDraftKey).not.toBe(discussionPost('星海旅人_ep5', 'a').localDraftKey);
});

test('regular topics and character discussions do not pick up an episode warning', () => {
	expect(discussionPost('夏日绘画接力', 'a').initialHashtags).toBe('#夏日绘画接力');
	const character = discussionPost('夏天_小满', 'a', '夏天');
	expect(character.initialHashtags).toBe('#夏天 #夏天_小满');
	expect(character.initialCw).toBeUndefined();
	expect(discussionLabel('夏天_小满')).toBe('夏天_小满');
	expect(discussionLabel('夏天_ep0')).toBe('夏天_ep0');
});

test('quotes only the note ID from a single local discussion URL', () => {
	const site = 'https://example.test';
	const post = site + '/notes/abc123';
	for (const suffix of ['', '/', '?a=b', '#anchor', '/replies?comment=child', '/renotes', '/reactions/']) {
		expect(pastedNoteId(post + suffix, site)).toBe('abc123');
	}
	for (const text of [site + '/notes/', post + '/bad', post + ' hello', post + '?id=1 cover', post + '\n' + post, 'https://other.test/notes/abc123']) {
		expect(pastedNoteId(text, site)).toBeUndefined();
	}
});
