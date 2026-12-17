/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { milestones, moveAchievement } from '@/utility/honors.js';

test('achievement reordering keeps the saved array intact and respects the ends', () => {
	const original = ['a', 'b', 'c'];
	expect(moveAchievement(original, 1, -1)).toEqual(['b', 'a', 'c']);
	expect(moveAchievement(original, 1, 1)).toEqual(['a', 'c', 'b']);
	expect(moveAchievement(original, 0, -1)).toEqual(original);
	expect(moveAchievement(original, 2, 1)).toEqual(original);
	expect(original).toEqual(['a', 'b', 'c']);
});

test('show one reachable milestone per category, skipping earned goals even after counts decline', () => {
	expect(milestones(['notes1', 'notes10', 'notes100', 'login3', 'login7', 'followers1', 'followers10', 'clickedClickHere'], {
		notesCount: 8, loggedInDays: 3, followersCount: 0, followingCount: 0,
		achievements: [{ name: 'followers1', unlockedAt: 100 }],
	})).toEqual([
		{ name: 'notes10', count: 8, goal: 10 },
		{ name: 'login7', count: 3, goal: 7 },
		{ name: 'followers10', count: 0, goal: 10 },
	]);
});
