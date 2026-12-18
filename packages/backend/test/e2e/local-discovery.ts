/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Redis } from 'ioredis';
import { loadConfig } from '@/config.js';
import { expect, test, vi } from 'vitest';
import { api, connectStream, initTestDb, post, signup } from '../utils.js';

test('local discovery filters before pagination while keeping historical conversations and favorites', async () => {
	const db = await initTestDb(true);
	const redis = new Redis(loadConfig().redis);
	const root = await signup({ username: 'root' });
	const reader = await signup({ username: 'reader' });
	const local = await signup({ username: 'soralocal' });
	const remote = await signup({ username: 'soraremote' });
	try {
		await api('following/create', { userId: remote.id }, reader);
		const original = await post(local, { text: '夏日 #soratopic' });
		const away = await post(remote, { text: '夏日 #soratopic #soraaway' });
		const comment = await post(reader, { text: '喜欢', replyId: away.id });
		const quote = await post(reader, { text: '夏日 感想', renoteId: away.id });
		const boost = await post(reader, { renoteId: away.id });
		expect((await api('notes/favorites/create', { noteId: away.id }, reader)).status).toBe(204);

		// Simulate pre-switch data without contacting another server.
		await db.query(`UPDATE "user" SET host = 'away.invalid' WHERE id = $1`, [remote.id]);
		await db.query(`UPDATE user_profile SET "userHost" = 'away.invalid' WHERE "userId" = $1`, [remote.id]);
		await db.query(`UPDATE note SET "userHost" = 'away.invalid' WHERE id = $1`, [away.id]);
		await db.query(`UPDATE note SET "renoteUserHost" = 'away.invalid' WHERE "renoteId" = $1`, [away.id]);
		await db.query(`UPDATE hashtag SET "mentionedLocalUsersCount" = 0, "mentionedRemoteUsersCount" = 1 WHERE name = 'soraaway'`);

		const setMode = async (federation: 'all' | 'none', enableFanoutTimeline: boolean) => {
			expect((await api('admin/update-meta', { federation, enableFanoutTimeline }, root)).status).toBe(204);
		};
		await setMode('none', false);
		const hour = Math.floor((Date.now() - Date.UTC(2023, 0, 1)) / 3600000);
		await redis.zadd('featuredHashtagsRanking:' + hour, 50, 'soraaway', 1, 'soratopic');
		await redis.zadd('featuredGlobalNotesRanking:' + Math.floor(hour / 72), 30, away.id, 20, boost.id, 10, original.id);
		expect((await api('hashtags/trend', {}, reader)).body.map(t => t.tag)).toEqual(['soratopic']);
		expect((await api('notes/featured', {}, reader)).body.map(n => n.id)).toEqual([original.id]);
		expect((await api('users/search', { query: 'sora', origin: 'remote' }, reader)).body).toEqual([]);
		expect((await api('users', { origin: 'combined' }, reader)).body.map(u => u.id)).not.toContain(remote.id);
		const received: string[] = [];
		const stream = await connectStream(reader, 'hashtag', msg => received.push(msg.body.id), { q: [['soratopic']] });
		try {
			for (const message of [{ ...away, user: { ...away.user, host: 'away.invalid' } }, original]) {
				await redis.publish(loadConfig().host, JSON.stringify({ channel: 'notesStream', message }));
			}
			await vi.waitFor(() => expect(received).toEqual([original.id]), { timeout: 3000 });
		} finally {
			stream.close();
		}
		for (const viewer of [undefined, reader]) {
			expect((await api('users/search', { query: 'sora' }, viewer)).body.map(u => u.id)).toEqual([local.id]);
			expect((await api('users/search-by-username-and-host', { username: 'sora' }, viewer)).body.map(u => u.id)).toEqual([local.id]);
			expect((await api('users/search-by-username-and-host', { username: 'sora', host: 'away.invalid' }, viewer)).body).toEqual([]);
			expect((await api('hashtags/search', { query: 'sora' }, viewer)).body).toEqual(['soratopic']);
			expect((await api('hashtags/list', { sort: '+mentionedUsers' }, viewer)).body.map(t => t.tag)).not.toContain('soraaway');
			expect((await api('notes/search-by-tag', { tag: 'soratopic', limit: 1 }, viewer)).body.map(n => n.id)).toEqual([original.id]);
			expect((await api('notes/search', { query: '夏日' }, viewer)).body.map(n => n.id)).toEqual([quote.id, original.id]);
		}
		for (const fanout of [false, true]) {
			await setMode('none', fanout);
			for (const endpoint of ['notes/timeline', 'notes/local-timeline', 'notes/hybrid-timeline'] as const) {
				const res = await api(endpoint, { limit: 10 }, reader);
				expect(res.status).toBe(200);
				const ids = res.body.map(n => n.id);
				expect(ids, endpoint).toContain(quote.id);
				expect(ids).not.toContain(away.id);
				expect(ids).not.toContain(boost.id);
			}
		}
		expect((await api('i/favorites', {}, reader)).body.map(f => f.note.id)).toContain(away.id);
		expect((await api('notes/show', { noteId: quote.id }, reader)).body.renote?.id).toBe(away.id);
		expect((await api('notes/show', { noteId: comment.id }, reader)).body.reply?.id).toBe(away.id);
		expect((await api('notes/replies', { noteId: away.id }, reader)).body.map(n => n.id)).toContain(comment.id);
		await setMode('all', false);
		expect((await api('users/search', { query: 'sora' }, reader)).body.map(u => u.id)).toContain(remote.id);
		expect((await api('notes/search-by-tag', { tag: 'soratopic' }, reader)).body.map(n => n.id)).toContain(away.id);
	} finally {
		await redis.quit();
		await db.destroy();
	}
});
