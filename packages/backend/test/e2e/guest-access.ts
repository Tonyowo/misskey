/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { api, port, post, signup, uploadFile } from '../utils.js';

test('visitors only receive a fixed selection of safe public originals', async () => {
	const root = await signup({ username: 'root' });
	const member = await signup({ username: 'member' });
	const note = await post(member, { text: 'public sample' });
	await post(member, { text: 'content warning', cw: 'spoiler' });
	await post(member, { text: 'reply', replyId: note.id });
	await post(member, { text: 'quote', renoteId: note.id });
	await post(member, { text: 'followers', visibility: 'followers' });
	await post(member, { text: 'mention @root' });
	await post(member, { text: 'unlisted', visibility: 'home' });
	const noteId = note.id;
	expect((await api('notes/show', { noteId })).status).toBe(401);
	expect((await api('notes/show', { noteId }, root)).status).toBe(200);
	expect((await api('notes/replies', { noteId })).status).toBe(401);
	expect((await api('notes/search', { query: 'public' })).status).toBe(401);
	expect((await api('users/show', { userId: member.id })).status).toBe(401);
	expect((await api('works/search', {})).status).toBe(401);
	expect((await api('meta', {})).status).toBe(200);

	for (const enableFanoutTimeline of [false, true]) {
		await api('admin/update-meta', { enableFanoutTimeline }, root);
		const latest = await api('notes/local-timeline', { withReplies: true, withRenotes: true });
		expect(latest.body.map(n => n.id)).toEqual([noteId]);
		expect((await api('notes/local-timeline', { untilId: noteId })).body).toEqual([]);
	}
	const file = (await uploadFile(member)).body!;
	const media = await post(member, { text: 'media', fileIds: [file.id] });
	const preview = (await api('notes/local-timeline', {})).body[0];
	expect(preview.id).toBe(media.id);
	expect(preview.fileIds).toEqual(preview.files?.map(f => f.id));
	expect(JSON.stringify(preview)).not.toContain(file.url);
	await api('drive/files/update', { fileId: file.id, isSensitive: true }, member);
	expect((await api('notes/local-timeline', {})).body.map(n => n.id)).toEqual([noteId]);
	for (let i = 0; i < 11; i++) await post(member, { text: String(i) });
	expect((await api('notes/local-timeline', { limit: 100 })).body).toHaveLength(10);
	await api('admin/update-meta', { ugcVisibilityForVisitor: 'none' }, root);
	expect((await api('notes/local-timeline', {})).body).toEqual([]);
});

test('only one concurrent login exchange may claim a session', async () => {
	const user = await signup();
	const session = randomUUID();
	const issue = () => api('miauth/gen-token', { session, permission: ['read:account'] }, user);
	const issued = await Promise.all([issue(), issue()]);
	expect(issued.map(r => r.status).sort()).toEqual([200, 400]);
	const check = async () => {
		const response = await fetch(`http://127.0.0.1:${port}/api/miauth/${session}/check`, { method: 'POST' });
		return await response.json() as { ok: boolean };
	};
	const results = await Promise.all([check(), check()]);
	expect(results.filter(r => r.ok)).toHaveLength(1);
	expect(await check()).toEqual({ ok: false });

	const app = await api('app/create', { name: 'test', description: 'test', permission: ['read:account'] }, user);
	const appSecret = app.body.secret!;
	const { token } = (await api('auth/session/generate', { appSecret })).body;
	await api('auth/accept', { token }, user);
	const claim = () => api('auth/session/userkey', { token, appSecret });
	const responses = await Promise.all([claim(), claim()]);
	expect(responses.map(r => r.status).sort()).toEqual([200, 400]);
});
