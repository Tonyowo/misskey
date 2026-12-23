/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { discussionPicks } from '@/utility/discussion-picks.js';

const pool = ['film', 'film', 'anime', 'game'].map((tag, i) => ({ id: String(i), userId: String(i), tags: [tag] }));

test('prefers unread posts and a different topic, retaining the full feed', () => {
	const result = discussionPicks(pool, { limit: 4, viewed: new Set(['3']) });
	expect(result.map(post => post.id)).toEqual(['0', '2', '1', '3']);
	expect(pool[1].id).toBe('1');
});

test('suppresses duplicate articles across cards, keeping distinct episodes', () => {
	const posts = ['1&utm_source=test', '1', '2', '2&fbclid=x'].map((q, i) => ({ ...pool[i], text: 'https://example.org/watch?episode=' + q }));
	expect(discussionPicks(posts, { displayed: [posts[0]], limit: 2 })).toEqual([posts[2]]);
});

test('respects hidden episode series and repeated text even when authors differ', () => {
	const text = '这是同一篇反复发布的文章，虽然来自不同账号，也只需要展示一条完整的内容。';
	const posts = pool.map(item => ({ ...item, text }));
	posts[0].tags = ['film_ep12'];
	expect(discussionPicks(posts, { hidden: ['film'], limit: 2 })).toEqual([posts[2]]);
});
