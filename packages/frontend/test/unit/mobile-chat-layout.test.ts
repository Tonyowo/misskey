/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { caretScrollDelta, fromConversationList, isChatDetail, nearLatest, viewportBounds } from '@/pages/chat/mobile-layout.js';

test('only conversation detail routes replace the mobile footer', () => {
	for (const path of ['/chat/user/123', '/chat/room/a/']) expect(isChatDetail(path)).toBe(true);
	for (const path of ['/chat', '/my/messages', '/chat/messages/a', '/chat/room/a/edit']) expect(isChatDetail(path)).toBe(false);
});

test('accounts for a panned visual viewport without double scaling', () => {
	const keyboard = { offsetTop: 64, height: 430, scale: 1 };
	expect(viewportBounds(keyboard)).toEqual({ top: '64px', height: '430px' });
	expect(viewportBounds({ ...keyboard, height: 844, offsetTop: -3 })).toEqual({ top: '0px', height: '844px' });
	expect(viewportBounds({ ...keyboard, scale: 2 })).toBeUndefined();
});

test('reveals a clipped caret in both directions and leaves visible lines alone', () => {
	const box = new DOMRect(0, 100, 180, 140);
	expect(caretScrollDelta(box, new DOMRect(5, 235, 0, 18))).toBe(19);
	expect(caretScrollDelta(box, new DOMRect(5, 90, 0, 18))).toBe(-16);
	expect(caretScrollDelta(box, new DOMRect(5, 165, 0, 18))).toBe(0);
});

test('reverse scrolling respects a reader browsing older messages', () => {
	expect(nearLatest(-0.5)).toBe(true);
	expect(nearLatest(-120)).toBe(false);
});

test('restores filters only for an in-app navigation from the conversation list', () => {
	expect(fromConversationList('/my/messages?q=abc&filter=direct', '/chat/user/abc')).toBe(true);
	expect(fromConversationList('/chat?tab=groups', '/chat/room/xyz?messageId=123')).toBe(true);
	expect(fromConversationList('/chat/user/abc', '/chat/room/xyz')).toBe(false);
	expect(fromConversationList('/my/messages', '/chat/messages/123')).toBe(false);
	expect(fromConversationList('/@abc', '/chat/user/abc')).toBe(false);
});

test('room links return to the interest group directory only when opened there', () => {
	expect(fromConversationList('/explore#groups', '/chat/room/abc')).toBe(true);
	expect(fromConversationList('/explore#groups', '/chat/user/abc')).toBe(false);
	expect(fromConversationList('/explore#users', '/chat/room/abc')).toBe(false);
});
