/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { changedSettings } from '@/utility/changed-settings.js';

test('editing chat visibility never resubmits a stale unlocked account state', () => {
	const old = { isLocked: false, chatScope: 'everyone' };
	expect(changedSettings(old, { ...old, chatScope: 'mutual' })).toEqual({ chatScope: 'mutual' });
	expect(changedSettings(old, old)).toEqual({});
});

test('explicitly clearing privacy limits preserves false and null', () => {
	const old = { isLocked: true, makeNotesHiddenBefore: -60 as number | null };
	expect(changedSettings(old, { isLocked: false, makeNotesHiddenBefore: null })).toEqual({ isLocked: false, makeNotesHiddenBefore: null });
});
