/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { api, role, signup, successfulApiCall } from '../utils.js';

test('room review is audited, separated from ordinary chat, and preserves history across a pause', async () => {
	const root = await signup({ username: 'root' });
	const owner = await signup();
	const member = await signup();
	const mod = await signup();
	const staff = await role(root, { name: 'Staff', isModerator: true });
	expect((await api('admin/roles/assign', { roleId: staff.id, userId: mod.id }, root)).status).toBe(204);
	const room = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: '星海画社' }, user: owner });
	const roomId = room.id;
	const userId = member.id;
	const link = await successfulApiCall({ endpoint: 'chat/rooms/invite-links/create', parameters: { roomId }, user: owner });
	expect((await api('chat/rooms/invite-links/use', { code: link.code }, member)).body).toMatchObject({ isJoined: false });
	expect((await api('chat/rooms/join', { roomId }, member)).status).toBe(400);
	await successfulApiCall({ endpoint: 'chat/rooms/requests/create', parameters: { roomId }, user: member });
	await successfulApiCall({ endpoint: 'chat/rooms/requests/accept', parameters: { roomId, userId }, user: owner });
	const send = (text = '新作交流') => api('chat/messages/create-to-room', { toRoomId: roomId, text }, member);
	const msg = await send();
	expect(msg.status).toBe(200);
	const messageId = msg.body.id;
	const review = () => api('admin/chat-room-messages', { roomId }, mod);
	for (const who of [owner, member]) {
		expect((await api('admin/chat-rooms', {}, who)).status).toBe(403);
		expect((await api('admin/chat-room-messages', { roomId }, who)).status).toBe(403);
		expect((await api('admin/moderate-chat-room', { roomId, action: 'pause', reason: 'test' }, who)).status).toBe(403);
	}
	expect((await api('chat/messages/show', { messageId }, mod)).status).toBe(400);
	expect((await api('chat/messages/room-timeline', { roomId }, mod)).status).toBe(400);
	expect((await api('admin/chat-rooms', { query: '星海' }, mod)).body).toMatchObject([{ room: { id: roomId, isPaused: false }, lastActivity: expect.any(String) }]);
	expect((await review()).body.some(m => m.id === messageId)).toBe(true);
	await successfulApiCall({ endpoint: 'following/create', parameters: { userId }, user: owner });
	await successfulApiCall({ endpoint: 'following/create', parameters: { userId: owner.id }, user: member });
	const direct = await successfulApiCall({ endpoint: 'chat/messages/create-to-user', parameters: { toUserId: owner.id, text: '只给你看' }, user: member });
	const other = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: '另一间画室' }, user: member });
	const unrelated = await successfulApiCall({ endpoint: 'chat/messages/create-to-room', parameters: { toRoomId: other.id, text: '另一个讨论' }, user: member });
	for (const item of [direct, unrelated]) {
		expect((await api('chat/messages/show', { messageId: item.id }, mod)).status).toBe(400);
		expect((await api('admin/moderate-chat-room', { roomId, action: 'remove', messageId: item.id, reason: '测试' }, mod)).status).toBe(400);
		expect((await api('chat/messages/show', { messageId: item.id }, member)).status).toBe(200);
	}
	const act = (action: 'pause' | 'resume' | 'mute' | 'unmute' | 'remove') => api('admin/moderate-chat-room', {
		roomId, action, reason: '测试审核', ...(action === 'remove' ? { messageId } : { userId }),
	}, mod);
	expect((await act('mute')).status).toBe(204);
	expect((await api('admin/chat-rooms', { query: roomId }, mod)).body[0].staffMutes).toEqual([{ userId, username: member.username }]);
	expect((await api('chat/rooms/members/unmute', { roomId, userId }, owner)).status).toBe(400);
	expect((await send()).body).toMatchObject({ error: { code: 'MUTED_IN_ROOM' } });
	expect((await api('chat/rooms/transfer-owner', { roomId, userId }, owner)).body).toMatchObject({ error: { code: 'FORBIDDEN' } });
	await successfulApiCall({ endpoint: 'chat/rooms/leave', parameters: { roomId }, user: member });
	await successfulApiCall({ endpoint: 'chat/rooms/requests/create', parameters: { roomId }, user: member });
	await successfulApiCall({ endpoint: 'chat/rooms/requests/accept', parameters: { roomId, userId }, user: owner });
	expect((await send()).body).toMatchObject({ error: { code: 'MUTED_IN_ROOM' } });
	await successfulApiCall({ endpoint: 'chat/rooms/leave', parameters: { roomId }, user: member });
	await successfulApiCall({ endpoint: 'chat/rooms/invitations/create', parameters: { roomId, userId }, user: owner });
	await successfulApiCall({ endpoint: 'chat/rooms/join', parameters: { roomId }, user: member });
	expect((await send()).body).toMatchObject({ error: { code: 'MUTED_IN_ROOM' } });
	expect((await act('unmute')).status).toBe(204);
	await successfulApiCall({ endpoint: 'chat/rooms/leave', parameters: { roomId }, user: member });
	await successfulApiCall({ endpoint: 'chat/rooms/invitations/create', parameters: { roomId, userId }, user: owner });
	await successfulApiCall({ endpoint: 'chat/rooms/join', parameters: { roomId }, user: member });
	expect((await act('pause')).status).toBe(204);
	expect((await send()).body).toMatchObject({ error: { code: 'ROOM_PAUSED' } });
	expect((await api('chat/messages/show', { messageId }, member)).status).toBe(200);
	expect((await act('resume')).status).toBe(204);
	expect((await send()).status).toBe(200);
	for (let n = 0; n < 3; n++) expect((await send('https://example.org/test')).status).toBe(200);
	expect((await send('https://example.org/test?4')).body).toMatchObject({ error: { code: 'REPEATED_CHAT_LINK' } });
	expect((await act('remove')).status).toBe(204);
	expect((await act('remove')).status).toBe(400);
	expect((await review()).body.some(m => m.id === messageId)).toBe(false);
	const logs = await api('admin/show-moderation-logs', { type: 'moderateChatRoom' }, root);
	expect(logs.body.filter(l => l.info.action === 'remove')).toHaveLength(1);
	expect((await api('chat/rooms/delete', { roomId }, mod)).status).toBe(400);
	expect((await act('pause')).status).toBe(204);
	expect((await api('chat/rooms/delete', { roomId }, mod)).status).toBe(204);
});
