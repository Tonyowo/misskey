/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import * as assert from 'node:assert';
import { beforeAll, beforeEach, describe, test } from 'vitest';
import { api, failedApiCall, signup, successfulApiCall } from '../utils.js';
import type * as Misskey from 'misskey-js';

type ChatSummary = {
	invitations: number;
	myRequests: number;
	joiningRooms: number;
	ownedRooms: number;
	pendingRequests: number;
	unreadConversations: number;
	unreadMentionConversations: number;
};

describe('chat', () => {
	let alice: Misskey.entities.SignupResponse;
	let bob: Misskey.entities.SignupResponse;
	let charlie: Misskey.entities.SignupResponse;

	beforeAll(async () => {
		alice = await signup();
		bob = await signup();
		charlie = await signup();

		await successfulApiCall({
			endpoint: 'following/create',
			parameters: {
				userId: alice.id,
			},
			user: bob,
		});

		await successfulApiCall({
			endpoint: 'following/create',
			parameters: {
				userId: bob.id,
			},
			user: alice,
		});
	}, 1000 * 60 * 2);

	beforeEach(async () => {
		await Promise.all([alice, bob, charlie].map(async user => {
			await successfulApiCall({
				endpoint: 'chat/read-all',
				parameters: {},
				user,
			}, {
				status: 204,
			});
		}));
	});

	test('room invitations respect blocks in both directions', async () => {
		const owner = await signup();
		const target = await signup();
		const room = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: 'private room' }, user: owner });
		const otherRoom = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: 'other room' }, user: target });
		await successfulApiCall({ endpoint: 'blocking/create', parameters: { userId: target.id }, user: owner });
		const forbidden = { status: 400, code: 'FORBIDDEN', id: '6fc03a47-3db1-4ea5-8338-c9bd60f85042' } as const;
		await failedApiCall({ endpoint: 'chat/rooms/invitations/create', parameters: { roomId: room.id, userId: target.id }, user: owner }, forbidden);
		await failedApiCall({ endpoint: 'chat/rooms/invitations/create', parameters: { roomId: otherRoom.id, userId: owner.id }, user: target }, forbidden);
	});

	test('concurrent direct retries share one message without reviving unread state or deleted content', async () => {
		const parameters = { toUserId: alice.id, text: 'retry', clientMessageId: randomUUID().replaceAll('-', '') };
		const send = () => successfulApiCall({ endpoint: 'chat/messages/create-to-user', parameters, user: bob });
		const [one, two] = await Promise.all([send(), send()]);
		assert.strictEqual(one.id, two.id);
		const page = await successfulApiCall({ endpoint: 'chat/messages/user-timeline', parameters: { userId: bob.id }, user: alice });
		assert.strictEqual(page.filter(m => m.text === parameters.text).length, 1);
		assert.strictEqual((await send()).id, one.id);
		assert.strictEqual((await successfulApiCall({ endpoint: 'chat/summary', parameters: {}, user: alice })).unreadConversations, 0);
		const conflict = { status: 400, code: 'CHAT_MESSAGE_CONFLICT', id: '8997f483-b182-4227-9cf0-5e6ceba339f0' } as const;
		await failedApiCall({ endpoint: 'chat/messages/create-to-user', parameters: { ...parameters, text: 'changed' }, user: bob }, conflict);
		await successfulApiCall({ endpoint: 'chat/messages/delete', parameters: { messageId: one.id }, user: bob }, { status: 204 });
		await failedApiCall({ endpoint: 'chat/messages/create-to-user', parameters, user: bob }, conflict);
		const fresh = await successfulApiCall({ endpoint: 'chat/messages/create-to-user', parameters: { ...parameters, clientMessageId: randomUUID().replaceAll('-', '') }, user: bob });
		assert.notStrictEqual(fresh.id, one.id);
	});

	test('direct replies validate both participants, bind the receipt and forget deleted text', async () => {
		const original = await successfulApiCall({ endpoint: 'chat/messages/create-to-user', parameters: { toUserId: alice.id, text: '第七集' }, user: bob });
		const parameters = { toUserId: bob.id, text: '一起看', replyId: original.id, clientMessageId: randomUUID().replaceAll('-', '') };
		const send = () => successfulApiCall({ endpoint: 'chat/messages/create-to-user', parameters, user: alice });
		const reply = await send();
		assert.strictEqual(reply.replyPreview?.text, '第七集');
		await failedApiCall({ endpoint: 'chat/messages/create-to-user', parameters: { ...parameters, replyId: reply.id }, user: alice },
			{ status: 400, code: 'CHAT_MESSAGE_CONFLICT', id: '8997f483-b182-4227-9cf0-5e6ceba339f0' });
		const unavailable = { status: 400, code: 'CHAT_REPLY_UNAVAILABLE', id: '52a73ca9-c8f8-46aa-9979-a138bab401f3' } as const;
		const other = await signup();
		await successfulApiCall({ endpoint: 'following/create', parameters: { userId: bob.id }, user: other });
		await successfulApiCall({ endpoint: 'following/create', parameters: { userId: other.id }, user: bob });
		await failedApiCall({ endpoint: 'chat/messages/create-to-user', parameters, user: other }, unavailable);
		await successfulApiCall({ endpoint: 'chat/messages/delete', parameters: { messageId: original.id }, user: bob }, { status: 204 });
		assert.strictEqual((await send()).id, reply.id);
		const refreshed = await successfulApiCall({ endpoint: 'chat/messages/show', parameters: { messageId: reply.id }, user: bob });
		assert.strictEqual(refreshed.replyPreview, null);
		assert.strictEqual(refreshed.replyId, original.id);
		await failedApiCall({ endpoint: 'chat/messages/create-to-user', parameters: { ...parameters, clientMessageId: undefined }, user: alice }, unavailable);
	});

	test('history pages group before applying the cursor and reply refresh preserves unread state', async () => {
		const owner = await signup();
		const create = (name: string) => successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name }, user: owner });
		const a = await create('a');
		const b = await create('b');
		const send = (toRoomId: string) => successfulApiCall({ endpoint: 'chat/messages/create-to-room', parameters: { toRoomId, text: '更新' }, user: owner });
		const old = await send(a.id);
		const next = await send(b.id);
		const latest = await send(a.id);
		const history = (untilId?: string) => successfulApiCall({ endpoint: 'chat/history', parameters: { room: true, limit: 1, untilId }, user: owner });
		assert.strictEqual((await history())[0].id, latest.id);
		assert.strictEqual((await history(latest.id))[0].id, next.id);
		assert.deepStrictEqual(await history(next.id), []);
		const subset = await successfulApiCall({ endpoint: 'chat/messages/room-timeline', parameters: { roomId: a.id, messageIds: [old.id, next.id] }, user: owner });
		assert.deepStrictEqual(subset.map(m => m.id), [old.id]);
		const direct = await successfulApiCall({ endpoint: 'chat/messages/create-to-user', parameters: { toUserId: alice.id, text: '私聊' }, user: bob });
		const dm = await successfulApiCall({ endpoint: 'chat/messages/user-timeline', parameters: { userId: bob.id, messageIds: [direct.id, old.id] }, user: alice });
		assert.deepStrictEqual(dm.map(m => m.id), [direct.id]);
		assert.strictEqual((await successfulApiCall({ endpoint: 'chat/summary', parameters: {}, user: alice })).unreadConversations, 1);
	});

	test('room replies are scoped to one room and previews are resolved in history', async () => {
		const owner = await signup();
		const create = (name: string) => successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name }, user: owner });
		const a = await create('a');
		const b = await create('b');
		const original = await successfulApiCall({ endpoint: 'chat/messages/create-to-room', parameters: { toRoomId: a.id, text: '画册' }, user: owner });
		const parameters = { toRoomId: a.id, replyId: original.id, text: '收到' };
		const reply = await successfulApiCall({ endpoint: 'chat/messages/create-to-room', parameters, user: owner });
		const page = await successfulApiCall({ endpoint: 'chat/messages/room-timeline', parameters: { roomId: a.id }, user: owner });
		assert.strictEqual(page.find(m => m.id === reply.id)?.replyPreview?.text, '画册');
		await failedApiCall({ endpoint: 'chat/messages/create-to-room', parameters: { ...parameters, toRoomId: b.id }, user: owner },
			{ status: 400, code: 'CHAT_REPLY_UNAVAILABLE', id: '318141d7-e058-4f79-b2e3-1de8609e2f93' });
	});

	test('room receipts are sender scoped and survive mention cooldowns', async () => {
		const owner = await signup();
		const room = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: 'retries' }, user: owner });
		const parameters = { toRoomId: room.id, text: '@all 画画', clientMessageId: randomUUID().replaceAll('-', '') };
		const send = () => successfulApiCall({ endpoint: 'chat/messages/create-to-room', parameters, user: owner });
		const [one, two] = await Promise.all([send(), send()]);
		assert.strictEqual(one.id, two.id);
		assert.strictEqual((await send()).id, one.id);
		const other = await successfulApiCall({ endpoint: 'chat/messages/create-to-user', parameters: {
			toUserId: alice.id, text: parameters.text, clientMessageId: parameters.clientMessageId,
		}, user: bob });
		assert.notStrictEqual(other.id, one.id);
		const page = await successfulApiCall({ endpoint: 'chat/messages/room-timeline', parameters: { roomId: room.id }, user: owner });
		assert.strictEqual(page.filter(m => m.text === parameters.text).length, 1);
	});

	test('reading an older page preserves newer unread messages, even when the latest is later deleted', async () => {
		const send = (text: string) => successfulApiCall({
			endpoint: 'chat/messages/create-to-user',
			parameters: { toUserId: alice.id, text },
			user: bob,
		});
		const summary = () => successfulApiCall({ endpoint: 'chat/summary', parameters: {}, user: alice });
		await send('older');
		const latest = await send('latest');
		await successfulApiCall({ endpoint: 'chat/messages/user-timeline', parameters: { userId: bob.id, untilId: latest.id }, user: alice });
		assert.strictEqual((await summary()).unreadConversations, 1);
		await successfulApiCall({ endpoint: 'chat/messages/delete', parameters: { messageId: latest.id }, user: bob }, { status: 204 });
		await successfulApiCall({ endpoint: 'chat/messages/user-timeline', parameters: { userId: bob.id }, user: alice });
		assert.strictEqual((await summary()).unreadConversations, 0);
	});

	test('private chat scope produces a recoverable client error', async () => {
		const recipient = await signup();
		await successfulApiCall({ endpoint: 'i/update', parameters: { chatScope: 'mutual' }, user: recipient });
		await failedApiCall({
			endpoint: 'chat/messages/create-to-user',
			parameters: { toUserId: recipient.id, text: 'hello' },
			user: charlie,
		}, { status: 400, code: 'CHAT_NOT_ALLOWED', id: 'f93ba5e9-e6c7-4e02-a8dc-54eb86d46fa6' });
	});

	test('summary, history, and read-all stay in sync for direct and group chats', async () => {
		await successfulApiCall({
			endpoint: 'chat/messages/create-to-user',
			parameters: {
				toUserId: alice.id,
				text: 'hello alice',
			},
			user: bob,
		});

		const room = await successfulApiCall({
			endpoint: 'chat/rooms/create',
			parameters: {
				name: 'chat-test-room',
			},
			user: alice,
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/invitations/create',
			parameters: {
				roomId: room.id,
				userId: bob.id,
			},
			user: alice,
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/join',
			parameters: {
				roomId: room.id,
			},
			user: bob,
		}, {
			status: 204,
		});

		await successfulApiCall({
			endpoint: 'chat/messages/create-to-room',
			parameters: {
				toRoomId: room.id,
				text: 'hello room',
			},
			user: bob,
		});

		const summaryBefore = await api('chat/summary' as never, {} as never, alice);
		assert.strictEqual(summaryBefore.status, 200);
		const summaryBeforeBody = summaryBefore.body as ChatSummary;
		assert.strictEqual(summaryBeforeBody.ownedRooms, 1);
		assert.strictEqual(summaryBeforeBody.joiningRooms, 0);
		assert.strictEqual(summaryBeforeBody.unreadConversations, 2);

		const directHistory = await successfulApiCall({
			endpoint: 'chat/history',
			parameters: {
				room: false,
				limit: 10,
			},
			user: alice,
		});
		assert.strictEqual(directHistory.length, 1);
		assert.strictEqual(directHistory[0].text, 'hello alice');
		assert.strictEqual(directHistory[0].isRead, false);

		const roomHistory = await successfulApiCall({
			endpoint: 'chat/history',
			parameters: {
				room: true,
				limit: 10,
			},
			user: alice,
		});
		assert.strictEqual(roomHistory.length, 1);
		assert.strictEqual(roomHistory[0].text, 'hello room');
		assert.strictEqual(roomHistory[0].isRead, false);

		await successfulApiCall({
			endpoint: 'chat/read-all',
			parameters: {},
			user: alice,
		}, {
			status: 204,
		});

		const summaryAfter = await api('chat/summary' as never, {} as never, alice);
		assert.strictEqual(summaryAfter.status, 200);
		const summaryAfterBody = summaryAfter.body as ChatSummary;
		assert.strictEqual(summaryAfterBody.unreadConversations, 0);

		const directHistoryAfter = await successfulApiCall({
			endpoint: 'chat/history',
			parameters: {
				room: false,
				limit: 10,
			},
			user: alice,
		});
		assert.strictEqual(directHistoryAfter[0].isRead, true);

		const roomHistoryAfter = await successfulApiCall({
			endpoint: 'chat/history',
			parameters: {
				room: true,
				limit: 10,
			},
			user: alice,
		});
		assert.strictEqual(roomHistoryAfter[0].isRead, true);
	});

	test('group chat mentions are persisted and mention-all is admin-only', async () => {
		const room = await successfulApiCall({
			endpoint: 'chat/rooms/create',
			parameters: {
				name: 'chat-mention-room',
			},
			user: alice,
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/invitations/create',
			parameters: {
				roomId: room.id,
				userId: bob.id,
			},
			user: alice,
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/join',
			parameters: {
				roomId: room.id,
			},
			user: bob,
		}, {
			status: 204,
		});

		const memberMention = await successfulApiCall({
			endpoint: 'chat/messages/create-to-room',
			parameters: {
				toRoomId: room.id,
				text: `hello @${bob.username}`,
			},
			user: alice,
		});
		assert.deepStrictEqual((memberMention as any).mentions, [bob.id]);
		assert.strictEqual((memberMention as any).mentionAll, false);

		const nonMemberMention = await successfulApiCall({
			endpoint: 'chat/messages/create-to-room',
			parameters: {
				toRoomId: room.id,
				text: `hello @${charlie.username}`,
			},
			user: alice,
		});
		assert.deepStrictEqual((nonMemberMention as any).mentions, []);

		for (const mention of ['all', 'everyone', '全体成员', '全體成員', '全員']) {
			await failedApiCall({
				endpoint: 'chat/messages/create-to-room',
				parameters: {
					toRoomId: room.id,
					text: `@${mention} please read`,
				},
				user: bob,
			}, {
				status: 400,
				code: 'MENTION_ALL_FORBIDDEN',
				id: '5380b754-af85-478d-9fa1-afea8ab55a09',
			});
		}

		const allMention = await successfulApiCall({
			endpoint: 'chat/messages/create-to-room',
			parameters: {
				toRoomId: room.id,
				text: '@全体成员 please read',
			},
			user: alice,
		});
		assert.strictEqual((allMention as any).mentionAll, true);
	});

	test('group mention unread survives room mute and clears when read', async () => {
		const room = await successfulApiCall({
			endpoint: 'chat/rooms/create',
			parameters: {
				name: 'chat-muted-mention-room',
			},
			user: alice,
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/invitations/create',
			parameters: {
				roomId: room.id,
				userId: bob.id,
			},
			user: alice,
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/join',
			parameters: {
				roomId: room.id,
			},
			user: bob,
		}, {
			status: 204,
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/mute',
			parameters: {
				roomId: room.id,
				mute: true,
			},
			user: bob,
		}, {
			status: 204,
		});

		const mention = await successfulApiCall({
			endpoint: 'chat/messages/create-to-room',
			parameters: {
				toRoomId: room.id,
				text: `muted room ping @${bob.username}`,
			},
			user: alice,
		});

		const summaryBefore = await api('chat/summary' as never, {} as never, bob);
		assert.strictEqual(summaryBefore.status, 200);
		const summaryBeforeBody = summaryBefore.body as ChatSummary;
		assert.strictEqual(summaryBeforeBody.unreadConversations, 1);
		assert.strictEqual(summaryBeforeBody.unreadMentionConversations, 1);

		const roomHistory = await successfulApiCall({
			endpoint: 'chat/history',
			parameters: {
				room: true,
				limit: 10,
			},
			user: bob,
		});
		assert.strictEqual((roomHistory[0] as any).hasUnreadMention, true);
		assert.strictEqual((roomHistory[0] as any).mentionMessageId, mention.id);

		await successfulApiCall({
			endpoint: 'chat/messages/room-timeline',
			parameters: {
				roomId: room.id,
				limit: 10,
			},
			user: bob,
		});

		const summaryAfter = await api('chat/summary' as never, {} as never, bob);
		assert.strictEqual(summaryAfter.status, 200);
		const summaryAfterBody = summaryAfter.body as ChatSummary;
		assert.strictEqual(summaryAfterBody.unreadConversations, 0);
		assert.strictEqual(summaryAfterBody.unreadMentionConversations, 0);
	});

	test('group discovery, requests, moderation, and removal work together', async () => {
		const roomName = `chat-flow-room-${Date.now()}`;
		const room = await successfulApiCall({
			endpoint: 'chat/rooms/create',
			parameters: {
				name: roomName,
			},
			user: alice,
		});

		assert.strictEqual(room.discoverability, 'public');
		assert.strictEqual(room.joinPolicy, 'request_required');
		assert.strictEqual(room.allowJoinRequest, true);
		assert.strictEqual(room.isJoined, true);
		for (const legacy of [{ discoverability: 'private' }, { discoverability: 'unlisted' }, { joinPolicy: 'invite_only' }, { joinPolicy: 'public' }, { allowJoinRequest: false }]) {
			const change = await api('chat/rooms/update-settings', { roomId: room.id, ...legacy } as never, alice);
			assert.strictEqual(change.status, 400);
		}
		const legacyCreate = await api('chat/rooms/create', { name: 'hidden', discoverability: 'private' } as never, bob);
		assert.strictEqual(legacyCreate.status, 400);
		const directJoin = await api('chat/rooms/join', { roomId: room.id }, bob);
		assert.strictEqual(directJoin.status, 400);

		const updatedRoom = await successfulApiCall({
			endpoint: 'chat/rooms/update-settings',
			parameters: {
				roomId: room.id,
				joinPolicy: 'request_required',
				discoverability: 'public',
				allowJoinRequest: true,
			},
			user: alice,
		});
		assert.strictEqual(updatedRoom.joinPolicy, 'request_required');
		assert.strictEqual(updatedRoom.discoverability, 'public');
		const preview = await successfulApiCall({ endpoint: 'chat/rooms/show', parameters: { roomId: room.id }, user: bob });
		assert.strictEqual(preview.isJoined, false);
		assert.strictEqual(preview.announcement, '');
		assert.strictEqual(preview.pinnedMessageId, null);
		const timeline = await api('chat/messages/room-timeline', { roomId: room.id }, bob);
		assert.strictEqual(timeline.status, 400);

		const discoveredRooms = await successfulApiCall({
			endpoint: 'chat/rooms/discover' as never,
			parameters: {
				query: roomName,
				limit: 10,
			} as never,
			user: bob,
		});
		assert.ok((discoveredRooms as any[]).some(item => item.id === room.id));

		await successfulApiCall({
			endpoint: 'chat/rooms/requests/create',
			parameters: {
				roomId: room.id,
				message: 'please let me in',
			},
			user: bob,
		});

		const pendingRequests = await successfulApiCall({
			endpoint: 'chat/rooms/requests/list',
			parameters: {
				roomId: room.id,
				limit: 10,
			},
			user: alice,
		});
		assert.ok(pendingRequests.some(item => item.userId === bob.id));

		const membership = await successfulApiCall({
			endpoint: 'chat/rooms/requests/accept',
			parameters: {
				roomId: room.id,
				userId: bob.id,
			},
			user: alice,
		});
		assert.strictEqual(membership.userId, bob.id);

		const message = await successfulApiCall({
			endpoint: 'chat/messages/create-to-room',
			parameters: {
				toRoomId: room.id,
				text: 'hello after approval',
			},
			user: bob,
		});
		assert.strictEqual(message.text, 'hello after approval');

		await successfulApiCall({
			endpoint: 'chat/rooms/members/mute',
			parameters: {
				roomId: room.id,
				userId: bob.id,
				reason: 'test mute',
			},
			user: alice,
		}, {
			status: 204,
		});

		await failedApiCall({
			endpoint: 'chat/messages/create-to-room',
			parameters: {
				toRoomId: room.id,
				text: 'blocked while muted',
				replyId: message.id,
			},
			user: bob,
		}, {
			status: 400,
			code: 'MUTED_IN_ROOM',
			id: '67512792-fd66-4f82-a4ac-44ec9c75005e',
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/members/unmute',
			parameters: {
				roomId: room.id,
				userId: bob.id,
			},
			user: alice,
		}, {
			status: 204,
		});

		await successfulApiCall({
			endpoint: 'chat/rooms/members/kick',
			parameters: {
				roomId: room.id,
				userId: bob.id,
			},
			user: alice,
		}, {
			status: 204,
		});

		const roomsAfterKick = await successfulApiCall({
			endpoint: 'chat/rooms/discover' as never,
			parameters: {
				query: roomName,
				limit: 10,
			} as never,
			user: bob,
		});
		const roomAfterKick = (roomsAfterKick as any[]).find(item => item.id === room.id);
		assert.ok(roomAfterKick);
		assert.strictEqual(roomAfterKick.isJoined, false);
	});

	test('concurrent ownership transfers reject the stale request without losing a member', async () => {
		const room = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: 'owner-race' }, user: alice });
		for (const member of [bob, charlie]) {
			await successfulApiCall({ endpoint: 'chat/rooms/invitations/create', parameters: { roomId: room.id, userId: member.id }, user: alice });
			await successfulApiCall({ endpoint: 'chat/rooms/join', parameters: { roomId: room.id }, user: member }, { status: 204 });
		}
		const results = await Promise.all([bob, charlie].map(member => api('chat/rooms/transfer-owner', { roomId: room.id, userId: member.id }, alice)));
		assert.deepStrictEqual(results.map(result => result.status).sort(), [200, 400]);
		const roomAfter = results.find(result => result.status === 200)!.body;
		const currentOwner = roomAfter.ownerId === bob.id ? bob : charlie;
		const memberships = await successfulApiCall({ endpoint: 'chat/rooms/members', parameters: { roomId: room.id }, user: currentOwner });
		assert.deepStrictEqual(new Set([currentOwner.id, ...memberships.map(member => member.userId)]), new Set([alice.id, bob.id, charlie.id]));
		const leaveOwner = await api('chat/rooms/leave', { roomId: room.id }, currentOwner);
		assert.strictEqual(leaveOwner.status, 400);
	});
});
