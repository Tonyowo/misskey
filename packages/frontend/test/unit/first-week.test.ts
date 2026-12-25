/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import type { entities } from 'misskey-js';
import { canGuide, dailyTopics, finishGuide, receiptTopic, interactionKind, weekDay } from '@/utility/first-week.js';

test('seven days from signup, with no guest, future or malformed dates', () => {
	const account = { id: 'a', createdAt: new Date(1000).toISOString() };
	expect(weekDay(account, 999)).toBe(-1);
	expect(weekDay(account, 1000)).toBe(0);
	expect(weekDay(account, 1000 + 7 * 86400000 - 1)).toBe(6);
	expect(weekDay(account, 1000 + 7 * 86400000)).toBe(-1);
	expect(weekDay(null)).toBe(-1);
	expect(weekDay({ ...account, createdAt: '' })).toBe(-1);
});

test('dismissal is per account and kind', () => {
	const account = { id: 'new', createdAt: new Date().toISOString() };
	try {
		expect(canGuide(account, 'like')).toBe(true);
		finishGuide(account, 'like');
		expect(canGuide(account, 'like')).toBe(false);
		expect(canGuide(account, 'reply')).toBe(true);
		expect(canGuide({ ...account, id: 'other' }, 'like')).toBe(true);
	} finally {
		localStorage.removeItem('weekHint:new:like');
	}
});

test('only visible comments and likes from others qualify', () => {
	const kind = (type: string, reaction: string, id = 'other', isHidden = false) =>
		interactionKind({ type, reaction, user: { id }, note: { isHidden, replyId: 'parent' } } as entities.Notification, 'me');
	expect(kind('reaction', '❤️')).toBe('like');
	expect(kind('reaction', '🎉')).toBeNull();
	expect(kind('reaction', '❤', 'me')).toBeNull();
	expect(kind('reply', '')).toBe('reply');
	expect(kind('reply', '', 'other', true)).toBeNull();
	expect(kind('mention', '')).toBeNull();
});

test('rotate actual subscriptions without hidden topics or their episode tags', () => {
	const tags = ['a', 'skip', 'b', 'skip_ep1', 'c', 'd'];
	expect(dailyTopics(tags, ['skip'], 0)).toEqual(['a', 'b', 'c']);
	expect(dailyTopics(tags, ['skip'], 1)).toEqual(['d', 'a', 'b']);
	expect(dailyTopics([], [], 2)).toEqual([]);
	expect(dailyTopics(tags, [], -1)).toEqual([]);
});

test('a public receipt links one clear topic, never private or sensitive context', () => {
	const note = { tags: ['摄影'], visibility: 'public', cw: null } as entities.Note;
	expect(receiptTopic(note, [])).toBe('摄影');
	expect(receiptTopic(note, ['摄影'])).toBeNull();
	for (const changes of [{ tags: [] }, { tags: ['摄影', '风景'] }, { tags: ['作品_ep1'] }, { cw: '' }, { hasReplyVisibleContent: true }, { visibility: 'followers' }, { visibility: 'specified' }]) {
		expect(receiptTopic({ ...note, ...changes } as entities.Note, [])).toBeNull();
	}
});
