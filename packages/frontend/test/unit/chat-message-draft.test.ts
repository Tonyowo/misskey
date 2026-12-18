/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { canRestoreRejectedMessage, messageDraft, newPendingMessage } from '@/pages/chat/message-draft.js';

describe('chat message drafts', () => {
	const room = { type: 'room', id: 'one' } as const;
	const alice = messageDraft('alice', room);
	const bob = messageDraft('bob', room);
	const content = { text: '春日画社\n🌸', file: { id: 'picture', name: '草稿.png' } };

	afterEach(() => {
		vi.restoreAllMocks();
		window.localStorage.clear();
	});

	test('isolates owners, rooms, direct messages and attachments', () => {
		alice.write(content);
		expect(bob.read()).toBeNull();
		expect(messageDraft('alice', { ...room, id: 'two' }).read()).toBeNull();
		expect(messageDraft('alice', { type: 'user', id: room.id }).read()).toBeNull();
		bob.write({ text: '', file: content.file });
		expect(messageDraft('alice', room).read()).toEqual(content);
		alice.write({ text: '', file: null });
		expect(alice.read()).toBeNull();
		expect(bob.read()?.file).toEqual(content.file);
	});

	test('retains the original delivery ID and attachment separately from the next draft', () => {
		const pending = newPendingMessage(content.text, content.file);
		expect(pending.clientMessageId).toMatch(/^[0-9a-f]{32}$/);
		expect(newPendingMessage(content.text, content.file).clientMessageId).not.toBe(pending.clientMessageId);
		alice.write({ text: 'next', file: null, pending });
		const restored = messageDraft('alice', room).read();
		expect(restored).toEqual({ text: 'next', file: null, pending });
		expect(bob.read()).toBeNull();
		alice.write({ text: '', file: null, pending });
		expect(alice.read()?.pending).toEqual(pending);
		alice.write({ text: '', file: null, pending: null });
		expect(alice.read()).toBeNull();
	});

	test('preserves reply targets independently for retries and draft-only selections', () => {
		const pending = newPendingMessage(content.text, null, 'first');
		alice.write({ text: '', file: null, pending, replyId: 'second' });
		expect(alice.read()?.pending?.replyId).toBe('first');
		expect(bob.read()).toBeNull();
		alice.acknowledge(pending.clientMessageId);
		expect(alice.read()).toEqual({ text: '', file: null, replyId: 'second' });
		alice.write({ text: '', file: null });
		expect(alice.read()).toBeNull();
	});

	test('only clears the acknowledged delivery and preserves edits from another tab', () => {
		const other = messageDraft('alice', room);
		const pending = newPendingMessage('first', null);
		alice.write({ text: '', file: null, pending });
		other.write({ ...content, pending });
		alice.acknowledge(pending.clientMessageId);
		expect(other.read()).toEqual(content);
		const newer = newPendingMessage('next', null);
		other.write({ ...content, pending: newer });
		alice.acknowledge(pending.clientMessageId);
		expect(other.read()?.pending).toEqual(newer);
	});

	test('never retries malformed stored delivery IDs', () => {
		alice.write({ ...content, pending: { ...content, clientMessageId: 'invalid' } });
		expect(alice.read()).toEqual(content);
	});

	test('never assigns unowned legacy data, invalid JSON or mismatched owners', () => {
		const legacy = JSON.stringify({ 'room:one': { data: content } });
		window.localStorage.setItem('chatMessageDrafts', legacy);
		expect(alice.read()).toBeNull();
		const key = 'chatMessageDraft:alice:room:one';
		for (const value of ['{', JSON.stringify({ ...content, ownerId: 'bob' }), JSON.stringify({ ...content, ownerId: 'alice', file: {} })]) {
			window.localStorage.setItem(key, value);
			expect(alice.read()).toBeNull();
		}
		alice.write(content);
		expect(window.localStorage.getItem('chatMessageDrafts')).toBe(legacy);
	});

	test('reports storage failure without throwing in the editor', () => {
		vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => { throw new Error('quota'); });
		expect(alice.write(content)).toBe(false);
	});
});

describe('delivery rejection recovery', () => {
	const empty = { text: '', file: null };

	test('returns a rejected first attempt to the empty editor', () => {
		for (const code of ['ROOM_PAUSED', 'REPEATED_CHAT_LINK', 'MUTED_IN_ROOM', 'CHAT_NOT_ALLOWED', 'CHAT_REPLY_UNAVAILABLE']) {
			expect(canRestoreRejectedMessage(code, false, empty)).toBe(true);
			expect(canRestoreRejectedMessage(code, true, empty)).toBe(false);
		}
	});

	test('keeps the same delivery key on uncertain responses', () => {
		for (const code of [undefined, 'INTERNAL_ERROR', 'GATEWAY_TIMEOUT', 'CHAT_MESSAGE_CONFLICT']) {
			expect(canRestoreRejectedMessage(code, false, empty)).toBe(false);
		}
	});

	test('never replaces the next draft or its reply and attachment', () => {
		for (const next of [{ ...empty, text: '下一条' }, { ...empty, replyId: 'reply' }, { ...empty, file: { id: 'id', name: 'test' } }]) {
			expect(canRestoreRejectedMessage('MUTED_IN_ROOM', false, next)).toBe(false);
		}
	});
});
