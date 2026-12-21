/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { DeliverProcessorService } from '@/queue/processors/DeliverProcessorService.js';
import { Queue, type Job } from 'bullmq';
import { acceptsActivity, contacts } from '@/misc/limited-federation.js';
import { baseQueueOptions } from '@/queue/const.js';
import type { DeliverJobData } from '@/queue/types.js';
import { Redis } from 'ioredis';
import { loadConfig } from '@/config.js';
import { expect, test, vi } from 'vitest';
import { api, connectStream, initTestDb, post, signup } from '../utils.js';

test('local discovery filters before pagination while keeping historical conversations and favorites', async () => {
	const limited = process.env.WOWCOOL_LIMITED_FEDERATION === '1';
	const db = await initTestDb(true);
	const redis = new Redis(loadConfig().redis);
	const root = await signup({ username: 'root' });
	const reader = await signup({ username: 'reader' });
	const local = await signup({ username: 'soralocal' });
	const remote = await signup({ username: 'soraremote' });
	try {
		await api('following/create', { userId: local.id }, reader);
		await api('following/create', { userId: reader.id }, local);
		await api('following/create', { userId: remote.id }, reader);
		await api('following/create', { userId: reader.id }, remote);
		await api('following/create', { userId: remote.id }, root);
		await api('following/create', { userId: local.id }, remote);
		const original = await post(local, { text: '夏日 #soratopic' });
		const away = await post(remote, { text: '夏日 #soratopic #soraaway' });
		const comment = await post(reader, { text: '喜欢', replyId: away.id });
		const quote = await post(reader, { text: '夏日 感想', renoteId: away.id });
		const boost = await post(reader, { renoteId: away.id });
		expect((await api('notes/favorites/create', { noteId: away.id }, reader)).status).toBe(204);

		// Simulate pre-switch data without contacting another server.
		await db.query(`UPDATE "user" SET host = 'away.invalid', uri = 'https://away.invalid/users/a', inbox = 'https://away.invalid/users/a/inbox' WHERE id = $1`, [remote.id]);
		await db.query(`UPDATE user_profile SET "userHost" = 'away.invalid' WHERE "userId" = $1`, [remote.id]);
		await db.query(`UPDATE note SET "userHost" = 'away.invalid', uri = 'https://away.invalid/notes/1' WHERE id = $1`, [away.id]);
		await db.query(`UPDATE note SET "renoteUserHost" = 'away.invalid' WHERE "renoteId" = $1`, [away.id]);
		await db.query(`UPDATE hashtag SET "mentionedLocalUsersCount" = 0, "mentionedRemoteUsersCount" = 1 WHERE name = 'soraaway'`);

		const setMode = async (federation: 'all' | 'none', enableFanoutTimeline: boolean) => {
			expect((await api('admin/update-meta', { federation, enableFanoutTimeline }, root)).status).toBe(204);
		};
		await setMode('none', false);
		await api('i/update', { description: 'soralocal' }, local);
		await api('i/update', { description: 'soralocal' }, root);
		expect((await api('users/search', { query: 'soralocal', limit: 1 }, reader)).body.map(u => u.id)).toEqual([local.id]);
		expect((await api('users/search', { query: 'soralocal', offset: 1 }, reader)).body.map(u => u.id)).toEqual([root.id]);
		await api('i/update', { description: null }, root);
		expect((await api('users/search', { query: '＠ＳｏｒａＬｏｃａｌ' }, reader)).body.map(u => u.id)).toEqual([local.id]);
		expect((await api('notes/search', { query: 'soratopic 夏日', searchMode: 'latest' }, reader)).body.map(n => n.id)).toEqual([original.id]);
		expect((await api('i', {}, root)).body).toMatchObject({ followingCount: 1, followersCount: 0 });
		expect((await api('users/following', { userId: root.id }, root)).body.map(f => f.followeeId)).toEqual([remote.id]);
		expect((await api('users/following', { userId: root.id, mutualOnly: true }, root)).body).toEqual([]);
		expect((await api('users/following', { userId: root.id, search: ' @SoraRemote@away.invalid ' }, root)).body.map(f => f.followeeId)).toEqual([remote.id]);
		expect((await api('users/followers', { userId: local.id, search: 'reader', limit: 1 }, local)).body.map(f => f.followerId)).toEqual([reader.id]);
		expect((await api('users/followers', { userId: local.id, search: 'away.invalid' }, local)).body.map(f => f.followerId)).toEqual([remote.id]);
		expect((await api('users/following', { userId: reader.id, search: '%' }, reader)).body).toEqual([]);
		expect((await api('users/show', { userId: local.id }, reader)).body).toMatchObject({ followingCount: 1, followersCount: 2 });
		expect((await api('users/followers', { userId: local.id }, local)).body.map(f => f.followerId)).toEqual([remote.id, reader.id]);
		const sorted = await api('users', { sort: '+follower', origin: 'local' }, reader);
		expect(sorted.status).toBe(200);
		expect(sorted.body.find(u => u.id === reader.id)?.followersCount).toBe(2);
		expect((await api('hashtags/users', { tag: 'soratopic', sort: '+follower' }, reader)).status).toBe(200);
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
			expect((await api('i', {}, reader)).body).toMatchObject({ notesCount: 1, followersCount: 2, followingCount: 2 });
			expect((await api('users/show', { userId: reader.id }, local)).body).toMatchObject({ notesCount: 1, followingCount: 2, followersCount: 2 });
			expect((await api('users/show', { username: remote.username, host: 'away.invalid' }, reader)).body.id).toBe(remote.id);
			const first = (await api('users/following', { userId: reader.id, limit: 1 }, reader)).body;
			expect(first.map(f => f.followeeId)).toEqual([remote.id]);
			expect(first[0].followee?.host).toBe('away.invalid');
			expect((await api('users/following', { userId: reader.id, untilId: first[0].id }, reader)).body.map(f => f.followeeId)).toEqual([local.id]);
			expect((await api('users/followers', { userId: reader.id }, local)).body.map(f => f.followerId)).toEqual([remote.id, local.id]);
			expect((await api('users/following', { userId: reader.id, mutualOnly: true }, reader)).body.map(f => f.followeeId)).toEqual([remote.id, local.id]);
			expect((await api('users/show', { userId: reader.id })).body).toMatchObject({ followersCount: 1, followingCount: 1 });
			expect((await api('users/followers', { userId: reader.id })).body.map(f => f.followerId)).toEqual([local.id]);
			expect((await api('users/notes', { userId: reader.id, profileView: 'posts', limit: 1 }, local)).body.map(n => n.id)).toEqual([quote.id]);
			expect((await api('users/notes', { userId: reader.id, profileView: 'replies' }, local)).body.map(n => n.id)).toEqual([comment.id]);
			expect((await api('users/notes', { userId: reader.id, withReplies: true }, reader)).body.map(n => n.id)).not.toContain(boost.id);
			for (const endpoint of ['notes/timeline', 'notes/local-timeline', 'notes/hybrid-timeline'] as const) {
				const res = await api(endpoint, { limit: 10 }, reader);
				expect(res.status).toBe(200);
				const ids = res.body.map(n => n.id);
				expect(ids, endpoint).toContain(quote.id);
				expect(ids.includes(away.id), endpoint).toBe(limited && endpoint === 'notes/timeline');
				expect(ids).not.toContain(boost.id);
			}
		}
		expect((await api('i/favorites', {}, reader)).body.map(f => f.note.id)).toContain(away.id);
		expect((await api('notes/show', { noteId: quote.id }, reader)).body.renote?.id).toBe(away.id);
		expect((await api('notes/show', { noteId: comment.id }, reader)).body.reply?.id).toBe(away.id);
		expect((await api('notes/replies', { noteId: away.id }, reader)).body.map(n => n.id)).toContain(comment.id);
		const localBoost = await post(reader, { renoteId: original.id });
		expect((await api('i', {}, reader)).body.notesCount).toBe(2);
		expect((await api('notes/delete', { noteId: localBoost.id }, reader)).status).toBe(204);
		expect((await api('i', {}, reader)).body.notesCount).toBe(1);
		expect((await api('users/show', { username: 'missing', host: 'away.invalid' }, reader)).status).toBe(404);
		for (const ugcVisibilityForVisitor of ['all', 'none', 'local'] as const) {
			expect((await api('admin/update-meta', { ugcVisibilityForVisitor }, root)).status).toBe(204);
			const visible = ugcVisibilityForVisitor === 'all';
			const count = visible ? 2 : 1;
			expect((await api('users/show', { userId: reader.id })).body).toMatchObject({ followersCount: count, followingCount: count });
			expect((await api('users/following', { userId: reader.id })).body).toHaveLength(count);
			expect((await api('users/show', { userId: remote.id })).status).toBe(visible ? 200 : 404);
			expect((await api('users/followers', { userId: remote.id })).body).toHaveLength(visible ? 2 : 0);
		}
		const outsider = await signup({ username: 'outsider' });
		const base = loadConfig().url;
		const actor = 'https://away.invalid/users/a';
		const to = [base + '/users/' + reader.id];
		const object = { type: 'Note', attributedTo: actor, to };
		const create = { type: 'Create', actor, object };
		const accepts = (activity: unknown) => acceptsActivity(db.manager, base, remote.id, actor, activity);
		expect(await accepts(create)).toBe(true);
		expect(await accepts({ ...create, cc: [base + '/users/' + outsider.id] })).toBe(false);
		expect(await accepts({ ...create, object: { ...object, to: [{ id: to[0] }] } })).toBe(false);
		expect(await accepts({ ...create, object: { ...object, tag: [{ type: ['Mention'], href: base + '/users/' + outsider.id }] } })).toBe(false);
		expect(await accepts({ ...create, type: 'Follow' })).toBe(false);
		expect(await accepts({ ...create, type: 'Announce' })).toBe(false);
		expect(await accepts({ type: 'Like', actor, object: base + '/notes/' + original.id })).toBe(true);
		expect(await contacts(db.manager, outsider.id, remote.id)).toEqual([]);
		expect((await api('users/show', { userId: remote.id }, reader)).body.canFederate === true).toBe(limited);
		expect((await api('notes/show', { noteId: away.id }, reader)).body.canFederate === true).toBe(limited);
		expect((await api('notes/show', { noteId: away.id }, outsider)).body.canFederate).not.toBe(true);
		if (limited) {
			const queue = new Queue<DeliverJobData>('deliver', baseQueueOptions(loadConfig(), 'deliver'));
			try {
				const message = { text: 'hello', visibility: 'specified' as const, visibleUserIds: [remote.id] };
				expect((await api('notes/create', message, outsider)).status).toBe(400);
				const sent = await api('notes/create', message, reader);
				expect(sent.status).toBe(200);
				expect((await api('notes/reactions/create', { noteId: away.id, reaction: '❤' }, reader)).status).toBe(204);
				const deliveries = async () => (await queue.getWaiting()).map(j => j.data).filter(j => j.limitedPeerId === remote.id);
				await vi.waitFor(async () => expect(await deliveries()).toHaveLength(2));
				const jobs = await deliveries();
				expect(jobs.every(j => j.to === actor + '/inbox' && !j.isSharedInbox)).toBe(true);
				expect(jobs.map(j => JSON.parse(j.content).type).sort()).toEqual(['Create', 'Like']);
				// Run the worker against local rows with the network boundary replaced.
				const signedPost = vi.fn();
				const worker = new DeliverProcessorService(...[
					{ federation: 'none', blockedHosts: [] },
					{ manager: db.manager, find: async () => [] },
					{ isBlockedHost: () => false, toPuny: (h: string) => h },
					{ fetch: async () => null }, {}, { signedPost }, {},
					{ deliverSucc: vi.fn() }, { deliverd: vi.fn() },
					{ logger: { createSubLogger: () => ({}) } },
				] as unknown as ConstructorParameters<typeof DeliverProcessorService>);
				const run = (data: DeliverJobData) => worker.process({ data } as Job<DeliverJobData>);
				const delivery = jobs.find(j => JSON.parse(j.content).type === 'Create')!;
				expect(await run(delivery)).toBe('Success');
				expect(await run({ ...delivery, isSharedInbox: true })).toContain('skip');
				expect(await run({ ...delivery, user: { id: outsider.id } })).toContain('skip');
				expect((await api('notes/delete', { noteId: sent.body.createdNote.id }, reader)).status).toBe(204);
				expect(await run(delivery)).toContain('skip');
				await vi.waitFor(async () => expect((await deliveries()).map(j => JSON.parse(j.content).type)).toContain('Delete'));
				expect(signedPost).toHaveBeenCalledTimes(1);
			} finally {
				await queue.close();
			}
		}
		await setMode('all', false);
		expect((await api('i', {}, reader)).body).toMatchObject({ notesCount: 3, followersCount: 2, followingCount: 2 });
		expect((await api('users/search', { query: 'sora' }, reader)).body.map(u => u.id)).toContain(remote.id);
		expect((await api('notes/search-by-tag', { tag: 'soratopic' }, reader)).body.map(n => n.id)).toContain(away.id);
	} finally {
		await redis.quit();
		await db.destroy();
	}
});
