/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { api, signup, successfulApiCall, uploadFile } from '../utils.js';

test('discovery, approval, announcements, mute and history respect room membership', async () => {
	await signup({ username: 'root' });
	const owner = await signup();
	const viewer = await signup();
	const other = await signup();
	const room = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: '冬日画室', description: '一起画水彩' }, user: owner });
	const roomId = room.id;
	const userId = viewer.id;
	const newer = await successfulApiCall({ endpoint: 'chat/rooms/create', parameters: { name: '音乐茶会' }, user: other });
	const suggest = async (topics: string[] = []) => successfulApiCall({ endpoint: 'chat/rooms/discover', parameters: { suggested: true, topics }, user: viewer });
	expect((await suggest())[0].id).toBe(newer.id);
	expect((await suggest(['水彩']))[0].id).toBe(roomId);
	const send = (text: string, user = owner) => successfulApiCall({ endpoint: 'chat/messages/create-to-room', parameters: { toRoomId: roomId, text }, user });
	const first = await send('水彩 100%');
	expect((await suggest())[0].id).toBe(roomId);
	expect((await api('chat/rooms/mute', { roomId, mute: true }, viewer)).status).toBe(400);
	await successfulApiCall({ endpoint: 'chat/rooms/requests/create', parameters: { roomId, message: '喜欢水彩' }, user: viewer });
	expect((await suggest(['水彩'])).map(r => r.id)).toEqual([newer.id]);
	expect((await api('chat/rooms/requests/list', { roomId }, owner)).body[0].message).toBe('喜欢水彩');
	const requestId = (await api('chat/rooms/requests/list', { roomId }, owner)).body[0].id;
	for (const endpoint of ['chat/rooms/requests/accept', 'chat/rooms/requests/reject'] as const) {
		expect((await api(endpoint, { roomId, userId, requestId: newer.id }, owner)).body).toMatchObject({ error: { code: 'NO_SUCH_REQUEST' } });
	}
	await successfulApiCall({ endpoint: 'chat/rooms/requests/accept', parameters: { roomId, userId, requestId }, user: owner });
	expect((await api('chat/rooms/discover', { excludeJoined: true }, viewer)).body.map(r => r.id)).toEqual([newer.id]);
	const notice = { roomId, announcement: '周六晚八点\n水彩练习' };
	await successfulApiCall({ endpoint: 'chat/rooms/update-announcement', parameters: notice, user: owner });
	expect((await api('chat/rooms/show', { roomId }, viewer)).body.announcement).toBe(notice.announcement);
	expect((await api('chat/rooms/show', { roomId }, other)).body.announcement).toBe('');
	expect((await api('chat/rooms/mute', { roomId, mute: true }, viewer)).status).toBe(204);
	await api('chat/read-all', {}, viewer);
	const mine = await send('水彩练习', viewer);
	await send('水彩 1000');
	expect((await api('chat/summary', {}, viewer)).body.unreadConversations).toBe(0);
	await send('@all 水彩');
	expect((await api('chat/summary', {}, viewer)).body.unreadMentionConversations).toBe(1);
	const search = { roomId, query: '水彩', limit: 2 };
	const page = await successfulApiCall({ endpoint: 'chat/messages/search', parameters: search, user: viewer });
	expect(page).toHaveLength(2);
	expect((await api('chat/messages/search', { ...search, untilId: page[1].id }, viewer)).body.map(m => m.id)).toEqual([mine.id, first.id]);
	expect((await api('chat/messages/search', { ...search, onlyMine: true }, viewer)).body.map(m => m.id)).toEqual([mine.id]);
	expect((await api('chat/messages/search', { ...search, withFiles: true }, viewer)).body).toEqual([]);
	expect((await api('chat/messages/search', { ...search, query: '100%' }, viewer)).body.map(m => m.id)).toEqual([first.id]);
	const file = (await uploadFile(owner, { path: '192.png' })).body!;
	const photo = await successfulApiCall({ endpoint: 'chat/messages/create-to-room', parameters: { toRoomId: roomId, fileId: file.id }, user: owner });
	expect((await api('chat/messages/search', { roomId, query: '', withFiles: true }, viewer)).body.map(m => m.id)).toEqual([photo.id]);
	await successfulApiCall({ endpoint: 'chat/rooms/leave', parameters: { roomId }, user: viewer });
	expect((await api('chat/messages/search', search, viewer)).status).toBe(400);
	expect((await api('chat/messages/search', { query: '水彩' }, viewer)).body).toEqual([]);
});
