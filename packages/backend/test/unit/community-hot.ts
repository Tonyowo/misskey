/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { popularOrder } from '@/misc/community-hot.js';

test('hot periods decay points, drop out-of-window or inactive posts and alternate authors', () => {
	const items = [
		{ id: '1', userId: 'a', points: 5 },
		{ id: '2', userId: 'a', points: 4 },
		{ id: '3', userId: 'b', points: 2 },
		{ id: '20', userId: 'c', points: 6 },
		{ id: '24', userId: 'd', points: 40 },
		{ id: '168', userId: 'e', points: 90 },
		{ id: '0', userId: 'f', points: 0 },
	];
	expect(popularOrder(items, Number, 24)).toEqual(['1', '20', '2', '3']);
	expect(popularOrder(items, Number, 168)).toEqual(['24', '1', '20', '2', '3']);
});
