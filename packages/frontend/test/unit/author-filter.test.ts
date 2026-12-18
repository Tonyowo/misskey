/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { createAuthorFilter } from '@/utility/author-filter.js';

afterEach(() => { vi.useRealTimers(); });

test('removing one protection keeps the other one active', () => {
	const filter = createAuthorFilter();
	filter.setBlocked('a', true);
	filter.setMuted('a', true);
	filter.setBlocked('a', false);
	expect(filter.excludes('a')).toBe(true);
	expect(filter.excludes('b')).toBe(false);
	filter.setMuted('a', false);
	expect(filter.excludes('a')).toBe(false);
});

test('replacing a timed mute cancels its old expiry without clearing blocks', () => {
	vi.useFakeTimers();
	const filter = createAuthorFilter();
	filter.setMuted('a', true, Date.now() + 100);
	filter.setMuted('a', true, Date.now() + 200);
	vi.advanceTimersByTime(110);
	expect(filter.excludes('a')).toBe(true);
	filter.setBlocked('a', true);
	vi.advanceTimersByTime(100);
	expect(filter.excludes('a')).toBe(true);
	filter.setBlocked('a', false);
	expect(filter.excludes('a')).toBe(false);
});
