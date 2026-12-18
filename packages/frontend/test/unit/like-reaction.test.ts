/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { countLikes, getEmojiReactions, isLikeReaction } from '@/utility/like-reaction.js';

describe('likes using existing reactions', () => {
	test('omits likes and removed emoji from the extra reaction row', () => {
		expect(getEmojiReactions({ '❤️': 2, '👍': 1, like: 1, '😆': 0 })).toEqual({});
		expect(getEmojiReactions({ '❤': 3, '🎉': 2, ':cat@.': 1 })).toEqual({ '🎉': 2, ':cat@.': 1 });
	});

	test('counts normalized hearts and legacy thumbs only', () => {
		expect(countLikes({ '❤': 2, '❤️': 3, '👍': 4, '😆': 20, ':heart@.': 12 })).toBe(9);
	});
	test('does not treat every active reaction as a like', () => {
		expect(isLikeReaction(null)).toBe(false);
		expect(isLikeReaction('🎉')).toBe(false);
		expect(isLikeReaction('👍')).toBe(true);
		expect(isLikeReaction('❤︎')).toBe(true);
	});
});
