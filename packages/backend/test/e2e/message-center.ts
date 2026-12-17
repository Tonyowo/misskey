/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { api, post, role, signup, successfulApiCall } from '../utils.js';

test('the two read-all actions are independent and leave the read-only owner’s approval queue intact', async () => {
	const root = await signup({ username: 'root' });
	const owner = await signup();
	const reader = await signup();
	const room = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: '春日画社' }, user: owner });
	const roomId = room.id;
	await successfulApiCall({
		endpoint: 'chat/rooms/update-settings', parameters: { roomId, joinPolicy: 'request_required', discoverability: 'public' }, user: owner,
	});
	await successfulApiCall({ endpoint: 'chat/rooms/requests/create', parameters: { roomId }, user: reader });
	const summary = async () => (await api('chat/summary', {}, owner)).body;
	expect(await summary()).toMatchObject({ pendingRequests: 1 });
	expect((await api('chat/summary', {}, reader)).body).toMatchObject({ pendingRequests: 0, myRequests: 1 });
	const note = await post(owner, { text: '原画分享' });
	await post(reader, { replyId: note.id, text: '想看过程！' });
	const replies = async () => (await api('i/notifications', { markAsRead: false, includeTypes: ['reply'] }, owner)).body;
	await expect.poll(async () => (await replies())[0]?.isRead).toBe(false);
	const message = () => successfulApiCall({ endpoint: 'chat/messages/create-to-room', parameters: { toRoomId: roomId, text: '来看新图' }, user: root });
	await successfulApiCall({ endpoint: 'chat/rooms/invitations/create', parameters: { roomId, userId: root.id }, user: owner });
	await successfulApiCall({ endpoint: 'chat/rooms/join', parameters: { roomId }, user: root });
	await message();
	const readonly = await role(root, { name: 'Reader' }, { chatAvailability: { priority: 1, useDefault: false, value: 'readonly' } });
	expect((await api('admin/roles/assign', { userId: owner.id, roleId: readonly.id }, root)).status).toBe(204);
	await expect.poll(async () => (await api('i', {}, owner)).body.policies.chatAvailability).toBe('readonly');
	expect(await summary()).toMatchObject({ unreadConversations: 1, pendingRequests: 1 });
	expect((await api('chat/read-all', {}, owner)).status).toBe(204);
	expect(await summary()).toMatchObject({ unreadConversations: 0, pendingRequests: 1 });
	expect((await replies())[0].isRead).toBe(false);
	await message();
	expect((await api('notifications/mark-all-as-read', {}, owner)).status).toBe(204);
	expect((await replies())[0].isRead).toBe(true);
	expect(await summary()).toMatchObject({ unreadConversations: 1, pendingRequests: 1 });
	expect((await api('chat/rooms/requests/list', { roomId }, owner)).body.map(r => r.userId)).toEqual([reader.id]);
}, 45000);
