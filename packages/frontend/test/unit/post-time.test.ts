/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { createPostTimeFormatter } from '@/utility/post-time.js';

const formatter = createPostTimeFormatter('zh-CN');
const now = new Date(2026, 11, 21, 14, 32).getTime();
const list = (time: number, origin = now) => formatter.list(time, origin, '刚刚', () => 'relative');

test('use just now for the first minute, then delegate to relative minutes until an hour', () => {
	expect(list(now - 59999)).toBe('刚刚');
	expect(list(now - 60000)).toBe('relative');
	expect(list(now - 3599999)).toBe('relative');
	expect(list(now - 3600000)).toBe('今天 13:32');
});

test('use local calendar boundaries and a complete detail timestamp', () => {
	expect(list(new Date(2026, 11, 21, 0, 5).getTime())).toBe('今天 00:05');
	expect(list(new Date(2026, 11, 20, 23, 59).getTime())).toBe('昨天 23:59');
	expect(list(new Date(2026, 11, 18, 15, 30).getTime())).toBe('12月18日 15:30');
	expect(list(new Date(2025, 11, 18).getTime())).toBe('2025年12月18日');
	expect(list(new Date(2025, 11, 31, 23, 0).getTime(), new Date(2026, 0, 1, 1).getTime())).toBe('昨天 23:00');
	expect(formatter.detail(now)).toBe('2026年12月21日 14:32');
});
