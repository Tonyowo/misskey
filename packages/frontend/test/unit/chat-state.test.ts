/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import '../setup.unit.js';
import { globalEvents } from '@/events.js';
import {
	applyChatRoomPatch,
	chatReplyChain,
	emitChatHomeInvalidated,
	insertChatMessage,
	emitChatRoomCollectionsInvalidated,
	emitChatRoomUpdated,
	removeById,
	shouldRefreshChatCollections,
	upsertById,
} from '@/pages/chat/state.js';

describe('chat state helpers', () => {
	afterEach(() => {
		globalEvents.removeAllListeners();
	});

	test.each(['stream', 'receipt'])('merges duplicate message deliveries when %s arrives first', source => {
		const first = { id: 'a', createdAt: '2026-12-15T00:00:01Z', source };
		const list = [{ ...first, id: 'b', createdAt: '2026-12-15T00:00:02Z' }];
		expect(insertChatMessage(list, first, false)).toBe(true);
		expect(insertChatMessage(list, { ...first, source: 'duplicate' }, false)).toBe(false);
		expect(list.map(m => m.id)).toEqual(['b', 'a']);
		expect(list[1].source).toBe(source);
		expect(insertChatMessage(list, { ...first, id: 'older', createdAt: '2026-12-14T00:00:00Z' }, true)).toBe(false);
		expect(list).toHaveLength(2);
	});

	test('chat invalidation scopes only match subscribed collections', () => {
		expect(shouldRefreshChatCollections({
			roomId: 'room-a',
			scopes: ['members', 'counts'],
		}, ['joiningRooms'])).toBe(false);

		expect(shouldRefreshChatCollections({
			roomId: 'room-a',
			scopes: ['members', 'counts'],
		}, ['counts'])).toBe(true);

		expect(shouldRefreshChatCollections({
			roomId: 'room-a',
			scopes: ['joiningRooms'],
		}, ['joiningRooms'], 'room-b')).toBe(false);
	});

	test('upsertById keeps one copy of an entity and removeById deletes it', () => {
		const initial = [{
			id: 'a',
			value: 1,
		}, {
			id: 'b',
			value: 2,
		}];

		const updated = upsertById(initial, {
			id: 'b',
			value: 3,
		});

		expect(updated).toEqual([{
			id: 'b',
			value: 3,
		}, {
			id: 'a',
			value: 1,
		}]);

		expect(removeById(updated, 'b')).toEqual([{
			id: 'a',
			value: 1,
		}]);
	});

	test('applyChatRoomPatch updates nested room data', () => {
		const patched = applyChatRoomPatch({
			id: 'membership-1',
			room: {
				id: 'room-a',
				name: 'Before',
				memberCount: 2,
			} as any,
		}, {
			roomId: 'room-a',
			patch: {
				name: 'After',
				memberCount: 3,
			},
		});

		expect(patched.room).toMatchObject({
			id: 'room-a',
			name: 'After',
			memberCount: 3,
		});
	});

	test('chat emitters publish the expected payloads', () => {
		const onRoomUpdated = vi.fn();
		const onCollectionsInvalidated = vi.fn();
		const onHomeInvalidated = vi.fn();

		globalEvents.on('chatRoomUpdated', onRoomUpdated);
		globalEvents.on('chatRoomCollectionsInvalidated', onCollectionsInvalidated);
		globalEvents.on('chatHomeInvalidated', onHomeInvalidated);

		emitChatRoomUpdated('room-a', {
			memberCount: 4,
		});
		emitChatRoomCollectionsInvalidated('room-a', ['members', 'counts']);
		emitChatHomeInvalidated({
			reason: 'room-member-kicked',
			roomId: 'room-a',
			scopes: ['joiningRooms', 'counts'],
		});

		expect(onRoomUpdated).toHaveBeenCalledWith({
			roomId: 'room-a',
			patch: {
				memberCount: 4,
			},
		});
		expect(onCollectionsInvalidated).toHaveBeenCalledWith({
			roomId: 'room-a',
			scopes: ['members', 'counts'],
		});
		expect(onHomeInvalidated).toHaveBeenCalledWith({
			reason: 'room-member-kicked',
			roomId: 'room-a',
			scopes: ['joiningRooms', 'counts'],
		});
	});
});

describe('chat reply chains', () => {
	const link = (id: string, replyId: string) => ({ id, replyId, replyPreview: { author: replyId, text: replyId } });
	const sources = new Map(['a', 'b', 'c', 'd', 'e'].map((id, index, ids) => [id, link(id, ids[index - 1] ?? 'a')]));

	test('shows at most four levels, oldest first', () => {
		expect(chatReplyChain(link('f', 'e'), sources, new Set()).map(row => row.id)).toEqual(['b', 'c', 'd', 'e']);
	});

	test('stops before a hidden message and does not reveal older ancestors', () => {
		expect(chatReplyChain(link('f', 'e'), sources, new Set(['d'])).map(row => row.id)).toEqual(['e']);
		expect(chatReplyChain(link('f', 'e'), sources, new Set(['e']))).toEqual([]);
	});

	test('stops at deleted or unloaded sources and cycles', () => {
		expect(chatReplyChain({ id: 'b', replyId: 'a', replyPreview: null }, sources, new Set())).toEqual([]);
		expect(chatReplyChain(link('b', 'a'), sources, new Set())).toHaveLength(1);
		expect(chatReplyChain(link('f', 'e'), new Map(), new Set())).toHaveLength(1);
	});
});
