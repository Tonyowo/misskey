/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import WebSocket from 'ws';
import { Redis } from 'ioredis';
import { loadConfig } from '@/config.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { WorkSyncService } from '@/core/WorkSyncService.js';
import { MiChatRoom } from '@/models/ChatRoom.js';
import { MiRole } from '@/models/Role.js';
import { MiRoleAssignment } from '@/models/RoleAssignment.js';
import { MiWorkSync } from '@/models/WorkSync.js';
import type { HttpRequestService } from '@/core/HttpRequestService.js';
import { IdService } from '@/core/IdService.js';
import { MiUser } from '@/models/User.js';
import type { MiLocalUser } from '@/models/User.js';
import Awards from '@/server/api/endpoints/works/awards.js';
import AwardVote from '@/server/api/endpoints/works/award-vote.js';
import UpdateWork from '@/server/api/endpoints/admin/update-work.js';
import type { DataSource } from 'typeorm';
import type * as Misskey from 'misskey-js';
import { api, createAppToken, castAsError, connectStream, initTestDb, post, role, signup, uploadFile, port } from '../utils.js';
import { editorialGames } from '@/misc/work-source.js';
import { measureObjects } from '@/misc/media-storage.js';
import { claimMedia, leaseMediaJobs } from '@/misc/media-cleanup.js';
import { MiDriveFile } from '@/models/DriveFile.js';
import { MiNote } from '@/models/Note.js';
import { MiNoteRevision } from '@/models/NoteRevision.js';

describe('community upgrade', () => {
	let db: DataSource;
	let redis: Redis;
	let rootUser: Misskey.entities.SignupResponse;
	const idService = new IdService(loadConfig());
	let alice: Misskey.entities.SignupResponse;
	let bob: Misskey.entities.SignupResponse;
	let observer: Misskey.entities.SignupResponse;
	beforeAll(async () => {
		db = await initTestDb(true);
		const { MediaScan1797501181098 } = await import('../../migration/1797501181098-MediaScan.js');
		await new MediaScan1797501181098().up(db);
		rootUser = await signup({ username: 'root' });
		redis = new Redis(loadConfig().redis);
		alice = await signup({ username: 'alice' });
		bob = await signup({ username: 'bob' });
		observer = await signup({ username: 'observer' });
	});

	afterAll(async () => { await redis.quit(); await db.destroy(); });

	test('community feed keeps both windows, respects the cursor and checks privacy on cache hits', async ({ onTestFinished }) => {
		const reader = await signup();
		const artist = await signup();
		const other = await signup();
		const previous = await post(other, { text: 'previous' });
		const current = await post(other, { text: 'current' });
		const fresh = await post(artist, { text: '#夏夜 插画' });
		await post(artist, { text: '#夏夜 未公开', visibility: 'followers' });
		await post(artist, { text: '#夏夜 结局', cw: 'spoiler' });
		const windowId = Math.floor((Date.now() - Date.UTC(2023, 0, 1)) / (3 * 86400000));
		// Redis outlives the test database. Keep both fixtures above stale top-100
		// entries, and remove only our own IDs even when an assertion fails.
		const previousKey = 'featuredGlobalNotesRanking:' + (windowId - 1);
		const currentKey = 'featuredGlobalNotesRanking:' + windowId;
		onTestFinished(async () => {
			await redis.zrem(previousKey, previous.id);
			await redis.zrem(currentKey, current.id);
		});
		await redis.zadd(previousKey, Number.MAX_SAFE_INTEGER, previous.id);
		await redis.zadd(currentKey, Number.MAX_SAFE_INTEGER, current.id);
		const feed = async (untilId?: string) => {
			const result = await api('notes/featured', { limit: 2, community: true, untilId }, reader);
			expect(result.status).toBe(200);
			return result.body.map(item => item.id);
		};
		expect(await feed()).toEqual([fresh.id, current.id]);
		expect(await feed(current.id)).toEqual([previous.id]);
		await api('notes/delete', { noteId: current.id }, other);
		expect(await feed()).toEqual([fresh.id, previous.id]);
		await post(alice, { text: '#夏夜 quote', renoteId: fresh.id });
		await post(alice, { text: '#夏夜 reply', replyId: fresh.id });
		await api('blocking/create', { userId: artist.id }, reader);
		await api('mute/create', { userId: other.id }, reader);
		await vi.waitFor(async () => expect(await feed()).toEqual([]));
		expect((await api('notes/local-timeline', { withReplies: true }, reader)).body).toEqual([]);
		expect((await api('notes/search-by-tag', { tag: '夏夜', publicOnly: true }, reader)).body).toEqual([]);
	});

	test('topic management limits results to the signed-in author across pages', async () => {
		const tag = 'topicmine';
		const older = await post(alice, { text: '#' + tag });
		await post(bob, { text: '#' + tag });
		const newer = await post(alice, { text: '#' + tag });
		const params = { query: [[tag]], mine: true, limit: 1 };
		expect((await api('notes/search-by-tag', params, observer)).body).toEqual([]);
		expect((await api('notes/search-by-tag', params, alice)).body.map(n => n.id)).toEqual([newer.id]);
		expect((await api('notes/search-by-tag', { ...params, untilId: newer.id }, alice)).body.map(n => n.id)).toEqual([older.id]);
	});

	test('topic boards only include discoverable public originals and respect blocks', async () => {
		const author = await signup();
		const reader = await signup();
		await post(author, { text: '#winterguitar #guitar' });
		await post(author, { text: '#privateguitar', visibility: 'followers' });
		await post(reader, { text: '#guitar' });
		const read = async (query?: string) => (await api('hashtags/discover', { query }, reader)).body;
		const rows = await read();
		expect(rows.find(r => r.tag === 'guitar')).toMatchObject({ authors: 2, posts: 2, participated: true });
		expect(rows.some(r => r.tag === 'privateguitar')).toBe(false);
		await vi.waitFor(async () => expect((await read('Ｇuitar')).map(r => r.tag)).toEqual(['guitar', 'winterguitar']));
		expect((await api('hashtags/discover', { query: 'guitar', limit: 1, offset: 1 }, reader)).body.map(row => row.tag)).toEqual(['winterguitar']);
		await api('blocking/create', { userId: author.id }, reader);
		await vi.waitFor(async () => expect((await read('guitar')).map(r => r.tag)).toEqual(['guitar']));
	});

	test('topic governance checks authority, visibility, revisions and merged subscriptions', async () => {
		const reader = await signup();
		const tag = 'sketches';
		const original = await post(alice, { text: '#sketches walk' });
		const other = await post(bob, { text: '#drawing' });
		const hidden = await post(alice, { text: '#sketches', visibility: 'followers' });
		const read = async () => (await api('hashtags/overview', { tag }, reader)).body;
		const edit = { tag, version: 0, action: 'edit', description: 'Gallery' } as const;
		await vi.waitFor(async () => expect((await api('hashtags/discover', { query: 'drawing' }, reader)).body.length).toBe(1));
		expect((await api('admin/topic', edit, reader)).status).not.toBe(204);
		expect((await api('admin/topic', edit, rootUser)).status).toBe(204);
		expect((await api('admin/topic', edit, rootUser)).status).toBe(400);
		for (const noteId of [hidden.id, other.id]) {
			expect((await api('admin/topic', { tag, version: 1, action: 'pin', noteId }, rootUser)).status).toBe(400);
		}
		expect((await api('admin/topic', { tag, version: 1, action: 'pin', noteId: original.id }, rootUser)).status).toBe(204);
		expect((await api('admin/topic', { tag, version: 2, action: 'feature', noteId: original.id }, rootUser)).status).toBe(204);
		expect(await read()).toMatchObject({ description: 'Gallery', pinned: { id: original.id }, featured: [{ id: original.id }] });
		const scope = ['client', 'community', 'topics'];
		for (const value of [tag, 'drawing']) await api('i/registry/set', { scope, key: 'tag:' + value, value }, reader);
		expect((await api('admin/topic', { tag, version: 3, action: 'merge', target: 'drawing' }, rootUser)).status).toBe(204);
		expect((await api('admin/topic', { tag: 'drawing', version: 1, action: 'merge', target: tag }, rootUser)).status).toBe(400);
		expect(await read()).toMatchObject({ canonical: 'drawing', posts: 2, pinned: { id: original.id } });
		expect((await api('i/registry/get-all', { scope }, reader)).body).toEqual({ 'tag:drawing': 'drawing' });
		for (const name of [tag, 'drawing']) expect((await api('notes/search-by-tag', { tag: name }, reader)).body.map(n => n.id)).toEqual([other.id, original.id]);
		await api('blocking/create', { userId: alice.id }, reader);
		await vi.waitFor(async () => expect(await read()).toMatchObject({ pinned: null, featured: [] }));
	});

	test('topic overview counts visible originals and hides small subscriber totals', async () => {
		const viewer = await signup();
		const author = await signup();
		const tag = 'nightwalk2';
		const read = async () => (await api('hashtags/overview', { tag }, viewer)).body;
		expect((await api('hashtags/overview', { tag })).status).toBe(400);
		const original = await post(author, { text: '#' + tag });
		await post(author, { text: '#' + tag, visibility: 'followers' });
		await post(viewer, { text: '#' + tag, replyId: original.id });
		await post(viewer, { text: '#' + tag, renoteId: original.id });
		const subscription = { scope: ['client', 'community', 'topics'], key: 'tag:' + tag, value: tag };
		await api('i/registry/set', subscription, viewer);
		await api('i/registry/set', subscription, author);
		expect(await read()).toMatchObject({ posts: 1, weekPosts: 1, subscribers: null, work: null });
		await api('i/registry/set', subscription, await signup());
		expect((await read()).subscribers).toBe(3);
		await api('blocking/create', { userId: author.id }, viewer);
		await vi.waitFor(async () => expect((await read()).posts).toBe(0));
	});

	test('public discovery ranks untagged posts, keeps private saves out and rechecks cached results', async () => {
		const viewer = await signup();
		const author = await signup();
		const second = await signup();
		const untagged = await post(author, { text: 'plain post' });
		const tagged = await post(second, { text: '#nightwalk' });
		const saved = await post(second, { text: 'only saved' });
		await post(second, { text: '#nightwalk private', visibility: 'followers' });
		await post(viewer, { text: '#nightwalk reply', replyId: untagged.id });
		await post(viewer, { text: 'again', replyId: untagged.id });
		await post(viewer, { text: 'reply', replyId: tagged.id });
		await api('notes/reactions/create', { noteId: tagged.id, reaction: '❤️' }, author);
		await api('notes/favorites/create', { noteId: saved.id }, viewer);
		const hot = async (untilId?: string) => {
			const response = await api('notes/featured', { period: 'day', untilId }, viewer);
			expect(response.status).toBe(200);
			return response.body.map(n => n.id);
		};
		const topics = async () => (await api('notes/search-by-tag', { tag: 'nightwalk', discovery: true }, viewer)).body.map(n => n.id);
		const ranked = await hot();
		expect(ranked).toContain(untagged.id);
		expect(ranked).not.toContain(saved.id);
		expect(ranked.indexOf(tagged.id)).toBeGreaterThanOrEqual(0);
		expect(ranked.indexOf(tagged.id)).toBeLessThan(ranked.indexOf(untagged.id));
		expect(await hot(tagged.id)).toContain(untagged.id);
		expect(await topics()).toEqual([tagged.id]);
		await api('blocking/create', { userId: second.id }, viewer);
		await api('mute/create', { userId: author.id }, viewer);
		expect(await topics()).toEqual([]);
		expect((await hot()).filter(id => id === tagged.id || id === untagged.id)).toEqual([]);
	});

	test('album requires author grant, independent moderation and withdrawal wins over stale approvals', async () => {
		const artist = await signup();
		const reader = await signup();
		const event = { title: '【活动】写生', text: '#夏日写生', eventTarget: 'album:夏日写生', imageUrl: null, silence: true };
		const { id: announcementId } = (await api('admin/announcements/create', event, rootUser)).body;
		const fileIds = [(await uploadFile(artist)).body!.id];
		const work = await post(artist, { text: event.text, fileIds });
		await post(artist, { text: event.text, fileIds, cw: 'spoiler' });
		const episode = await post(artist, { text: event.text + ' #夏日_ep6 结局', fileIds });
		const page = await fetch('http://localhost:' + port + '/notes/' + episode.id);
		const html = await page.text();
		// Anonymous HTML must not carry the post, even as hydration data.
		expect(html).toContain('noindex');
		expect(html).not.toContain('结局');
		expect(html).not.toContain(episode.files![0].url);
		await post(artist, { text: event.text, fileIds, visibility: 'followers' });
		const list = async (mode: 'show' | 'mine' | 'review', user = reader) => {
			const result = await api('announcements/album', { announcementId, mode }, user);
			expect(result.status).toBe(200);
			return result.body.items;
		};
		const own = await list('mine', artist);
		expect(own.map(item => item.note.id)).toEqual([work.id]);
		const change = async (action: Misskey.entities.AnnouncementsAlbumUpdateRequest['action'], user: typeof reader, version: string, reason = '') =>
			(await api('announcements/album-update', { action, announcementId, noteId: work.id, version, reason }, user)).status;
		expect(await list('show')).toEqual([]);
		expect(await change('grant', reader, own[0].version)).toBe(400);
		expect(await change('grant', artist, own[0].version)).toBe(204);
		expect(await list('show')).toEqual([]);
		expect(await list('review')).toEqual([]);
		const pending = (await list('review', rootUser))[0];
		expect(await change('approve', artist, pending.version)).toBe(400);
		expect(await change('approve', rootUser, pending.version)).toBe(204);
		const shown = (await list('show'))[0];
		expect(shown.note.id).toBe(work.id);
		const repeat = await api('admin/announcements/create', { ...event, title: '【活动】写生第二场' }, rootUser);
		expect((await api('announcements/album', { announcementId: repeat.body.id }, reader)).body.items).toEqual([]);
		expect(await change('approve', rootUser, pending.version)).toBe(400);
		expect(await change('dispute', reader, shown.version, '来源不明')).toBe(204);
		expect(await list('show')).toEqual([]);
		expect((await list('mine', artist))[0].reason).toBe('');
		const disputed = (await list('review', rootUser))[0];
		expect(disputed.reason).toBe('来源不明');
		expect(await change('pause', rootUser, disputed.version, '请补充署名')).toBe(204);
		expect(await change('appeal', artist, (await list('mine', artist))[0].version, '本人绘制')).toBe(204);
		const appeal = (await list('review', rootUser))[0];
		expect(appeal.reason).toContain('来源不明');
		expect(await change('withdraw', artist, appeal.version)).toBe(204);
		expect(await change('approve', rootUser, appeal.version)).toBe(400);
		expect(await list('show')).toEqual([]);
		expect((await api('notes/show', { noteId: work.id }, reader)).status).toBe(200);
	});

	test('subscribed discussions prioritize participation and retain monotonic private visits', async () => {
		const viewer = await signup();
		const writer = await signup();
		const tags = ['夏至特辑'];
		const first = await post(writer, { text: '#夏至特辑 灯塔' });
		const mine = await post(viewer, { replyId: first.id, text: '在哪里？' });
		const reply = await post(writer, { replyId: mine.id, text: '厦门' });
		const other = await post(writer, { text: '#夏至特辑 公路' });
		await post(writer, { replyId: other.id, text: '路线' });
		const updates = async () => (await api('notes/discussion-updates', { tags }, viewer)).body;
		await vi.waitFor(async () => expect((await updates())[0]).toMatchObject({ participated: true, threadId: mine.id, commentId: reply.id }));
		const visit = async (commentId: string) => api('notes/visit-discussion', { noteId: first.id, commentId }, viewer);
		expect((await visit(reply.id)).status).toBe(204);
		await visit(mine.id);
		expect((await updates()).map(row => row.note.id)).toEqual([other.id]);
		await post(writer, { replyId: first.id, text: 'private', visibility: 'followers' });
		expect(await updates()).toHaveLength(1);
		const more = await post(writer, { replyId: first.id, text: '附近还有码头' });
		expect((await updates())[0].commentId).toBe(more.id);
		await api('notes/delete', { noteId: more.id }, writer);
		expect(await updates()).toHaveLength(1);
		await api('mute/create', { userId: writer.id }, viewer);
		expect(await updates()).toEqual([]);
	});

	test('bucket inventory counts all pages and rejects partial totals', async () => {
		const read = vi.fn(async (token?: string) => ({
			$metadata: {}, IsTruncated: !token, NextContinuationToken: token ? undefined : 'next',
			Contents: [{ Size: token ? 3 : 12_000_000_000 }],
		}));
		expect(await measureObjects(read)).toMatchObject({ objects: 2, bytes: 12_000_000_003 });
		await expect(measureObjects(async () => ({ $metadata: {}, IsTruncated: true }))).rejects.toThrow();
	});

	test('legacy media report checks references without scheduling removal', async () => {
		const user = await signup();
		const image = (await uploadFile(user)).body!;
		const unused = (await uploadFile(user)).body!;
		const admin = (await uploadFile(rootUser)).body!;
		await post(user, { text: '画集', fileIds: [image.id] });
		expect((await api('admin/drive/media-report', {}, user)).status).toBe(403);
		const report = await api('admin/drive/media-report', {}, rootUser);
		expect(report.status).toBe(200);
		expect(report.body.rows.find(x => x.id === image.id)?.referenced).toBe(true);
		expect(report.body.rows.find(x => x.id === unused.id)?.referenced).toBe(false);
		expect(report.body.rows.some(x => x.id === admin.id)).toBe(false);
		expect((await db.manager.findOneByOrFail(MiDriveFile, { id: unused.id })).mediaCleanupAt).toBeNull();
	});

	test('media policy includes staff, storage controls require administrator', async () => {
		const member = await signup();
		const fake = { blob: new Blob(['plain text'], { type: 'image/png' }), name: 'photo.png' };
		const staff = await role(rootUser, { isModerator: true });
		for (const appoint of [false, true]) {
			if (appoint) await api('admin/roles/assign', { userId: member.id, roleId: staff.id }, rootUser);
			expect((await uploadFile(member, fake)).status).toBe(400);
			expect((await uploadFile(member)).status).toBe(200);
			expect((await api('admin/drive/storage', {}, member)).status).toBe(403);
		}
		expect((await uploadFile(rootUser, fake)).status).toBe(200);
		const file = (await uploadFile(bob, { postMedia: true })).body!;
		await db.manager.update(MiDriveFile, file.id, { mediaCleanupAt: new Date() });
		const data = (await api('admin/drive/storage', {}, rootUser)).body;
		expect(data.mode).toBe('local');
		expect(data.snapshot).toBeNull();
		expect(data.pending.some(x => x.id === file.id)).toBe(true);
		expect((await api('admin/drive/storage', { keepId: file.id }, rootUser)).body.pending.some(x => x.id === file.id)).toBe(false);
		expect((await db.manager.findOneByOrFail(MiDriveFile, { id: file.id })).mediaCleanupAt).toBeNull();
		expect((await api('admin/drive/storage', { keepId: file.id }, rootUser)).body).toMatchObject({ error: { code: 'NOT_PENDING' } });
	});

	test('media manager paginates equal sizes across folders without duplicates', async () => {
		const user = await signup();
		const folderId = (await api('drive/folders/create', { name: '作品' }, user)).body.id;
		const ids = [];
		for (let i = 0; i < 11; i++) ids.push((await uploadFile(user, { folderId: i % 2 ? folderId : undefined })).body!.id);
		for (const sort of ['+size', '-createdAt'] as const) {
			const params = { allFolders: true, sort, limit: 10 };
			const first = (await api('drive/files', params, user)).body;
			const next = (await api('drive/files', { ...params, offset: 10 }, user)).body;
			expect([...first, ...next].map(file => file.id).sort()).toEqual(ids.slice().sort());
		}
	});

	test('media cleanup defers to active writers and fails closed if tracking is disabled', async () => {
		const member = await signup();
		const file = (await uploadFile(member, { postMedia: true })).body!;
		await db.manager.update(MiDriveFile, file.id, { mediaCleanupAt: new Date(0) });
		const claim = () => claimMedia(db.manager, [file.id], 'local');
		await db.transaction(async writer => {
			await writer.update(MiUser, member.id, { bannerUrl: file.url });
			expect(await claim()).toHaveLength(0);
		});
		await db.query('ALTER TABLE emoji DISABLE TRIGGER capture_media_change');
		try {
			await expect(claim()).rejects.toThrow('Incomplete media write tracking');
		} finally {
			await db.query('ALTER TABLE emoji ENABLE TRIGGER capture_media_change');
		}
		expect(await db.manager.findOneByOrFail(MiDriveFile, { id: file.id })).toBeDefined();
		expect(await db.query('SELECT id FROM media_cleanup_job WHERE id=$1', [file.id])).toHaveLength(0);
	});

	test('media scans allow concurrent writes and catch late references before claiming or leasing', async () => {
		const member = await signup();
		const file = (await uploadFile(member, { postMedia: true })).body!;
		const runner = db.createQueryRunner();
		await runner.connect();
		const query = runner.manager.query.bind(runner.manager);
		let writes = 0;
		// Use a second connection after both snapshot queries, before the final NOWAIT fence.
		runner.manager.query = async (sql, ...args) => {
			if (sql.includes(' IN SHARE MODE NOWAIT')) {
				await db.transaction(async writer => {
					await writer.query("SET LOCAL lock_timeout = '100ms'");
					await writer.update(MiUser, member.id, { bannerUrl: file.url });
				});
				writes++;
			}
			return query(sql, ...args);
		};
		const due = () => db.manager.update(MiDriveFile, file.id, { mediaCleanupAt: new Date(0) });
		try {
			await due();
			expect(await claimMedia(runner.manager, [file.id], 'local')).toHaveLength(0);
			expect(writes).toBe(1);
			await db.manager.update(MiUser, member.id, { bannerUrl: null });
			await due();
			expect(await claimMedia(db.manager, [file.id], 'local')).toHaveLength(1);
			expect(await leaseMediaJobs(runner.manager, 'local')).toHaveLength(0);
			expect(writes).toBe(2);
			expect(await db.query('SELECT id FROM media_cleanup_job WHERE id=$1', [file.id])).toHaveLength(1);
		} finally {
			await runner.release();
			await db.query('DELETE FROM media_cleanup_job WHERE id=$1', [file.id]);
		}
	});

	test('post media only, grace period, references and durable deletion', async () => {
		const member = await signup();
		const upload = async (user = member, postMedia = true) => {
			const file = (await uploadFile(user, { postMedia })).body!;
			return db.getRepository(MiDriveFile).findOneByOrFail({ id: file.id });
		};
		expect((await upload(rootUser)).mediaCleanupAt).toBeNull();
		expect((await upload(await signup(), false)).mediaCleanupAt).toBeNull();
		const file = await upload();
		expect(file.mediaStorage).toBe('local');
		const ids = [file.id];
		const check = () => claimMedia(db.manager, ids, 'local');
		const due = () => db.manager.update(MiDriveFile, file.id, { mediaCleanupAt: new Date(0) });
		await due();
		const reused = await uploadFile(member, { postMedia: true, force: false });
		expect(reused.body?.id).toBe(file.id);
		expect(await check()).toHaveLength(0);
		await due();
		const alias = await upload();
		await db.manager.update(MiDriveFile, alias.id, { url: file.url });
		expect(await check()).toHaveLength(0);
		await db.manager.update(MiDriveFile, alias.id, { url: alias.url });
		await due();
		expect(await claimMedia(db.manager, ids, 'other-bucket')).toHaveLength(0);
		const note = await post(member, { text: '附图', fileIds: ids });
		await due();
		expect(await check()).toHaveLength(0);
		await api('notes/delete', { noteId: note.id }, member);
		const scheduled = await db.manager.findOneByOrFail(MiDriveFile, { id: file.id });
		expect(scheduled.mediaCleanupAt!.getTime() - Date.now()).toBeGreaterThan(71 * 3600000);
		expect(scheduled.mediaCleanupAt!.getTime() - Date.now()).toBeLessThan(73 * 3600000);
		expect(await check()).toHaveLength(0);
		await due();
		await db.manager.update(MiUser, member.id, { avatarId: file.id });
		expect(await check()).toHaveLength(0);
		await db.manager.update(MiUser, member.id, { avatarId: null, bannerUrl: file.url });
		await due();
		expect(await check()).toHaveLength(0);
		await db.manager.update(MiUser, member.id, { bannerUrl: null });
		await db.query('INSERT INTO avatar_decoration(id, url, name, description) VALUES ($1, $2, $3, $4)', [member.id, file.url, 'frame', 'test']);
		await due();
		expect(await check()).toHaveLength(0);
		await db.query('DELETE FROM avatar_decoration WHERE id=$1', [member.id]);
		await db.query('INSERT INTO emoji(id, name, "originalUrl", "publicUrl") VALUES ($1, $2, $3, $4)', [member.id, 'protected', file.url, file.thumbnailUrl ?? file.url]);
		await due();
		expect(await check()).toHaveLength(0);
		await db.query('DELETE FROM emoji WHERE id=$1', [member.id]);
		await due();
		expect(await check()).toHaveLength(1);
		expect(await db.query('SELECT keys FROM media_cleanup_job WHERE id=$1', ids)).toMatchObject([{ keys: expect.arrayContaining([file.accessKey]) }]);
		// A late URL reference protects even a queued retry. A restored row also wins.
		const lease = () => leaseMediaJobs(db.manager, 'local');
		const retry = () => db.query('UPDATE media_cleanup_job SET retry_at = now() WHERE id = $1', ids);
		await db.manager.update(MiUser, member.id, { bannerUrl: file.thumbnailUrl ?? file.url });
		expect(await lease()).toHaveLength(0);
		await db.manager.update(MiUser, member.id, { bannerUrl: null });
		await retry();
		await db.manager.update(MiDriveFile, alias.id, { url: file.url });
		expect(await lease()).toHaveLength(0);
		await db.manager.update(MiDriveFile, alias.id, { url: alias.url });
		await retry();
		expect(await leaseMediaJobs(db.manager, 'other-bucket')).toHaveLength(0);
		expect((await Promise.all([lease(), lease()])).flat().map(job => job.id)).toEqual(ids);
		expect(await lease()).toHaveLength(0);
	});

	test('account recovery is administrator-only and staff can moderate without private account data', async () => {
		const staff = await signup();
		const target = await signup();
		const userId = target.id;
		const mod = await role(rootUser, { isModerator: true });
		expect((await api('admin/roles/assign', { userId: staff.id, roleId: mod.id }, rootUser)).status).toBe(204);
		await db.query('UPDATE user_profile SET email = $1, "emailVerified" = true WHERE "userId" = $2', ['private@example.test', userId]);
		expect((await api('admin/show-user', { userId }, alice)).status).toBe(403);
		expect((await api('admin/show-user', { userId }, staff)).body).toMatchObject({
			email: null, signins: [], mutedWords: [], mutedInstances: [], notificationRecieveConfig: {},
		});
		const info = await api('admin/show-user', { userId }, rootUser);
		expect(info.body.email).toBe('private@example.test');
		expect(info.headers.get('cache-control')).toContain('no-store');
		const app = { token: await createAppToken(rootUser, ['write:admin:reset-password', 'write:admin:unset-mfa']) };
		for (const endpoint of ['admin/reset-password', 'admin/unset-mfa'] as const) {
			for (const actor of [alice, staff]) expect((await api(endpoint, { userId }, actor)).status).toBe(403);
			expect((await api(endpoint, { userId }, app)).body).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
		}
		expect((await api('users/report-abuse', { userId, comment: '   ' }, alice)).status).toBe(400);
		expect((await api('admin/unset-mfa', { userId }, rootUser)).status).toBe(204);
		expect((await api('admin/reset-password', { userId }, rootUser)).body.password).toHaveLength(20);
	});

	test('staff can moderate replies and posts but cannot appoint other staff', async () => {
		const staff = await signup();
		const mod = await role(rootUser, { isModerator: true, canEditMembersByModerator: true });
		const params = { userId: staff.id, roleId: mod.id };
		expect((await api('admin/roles/assign', params, rootUser)).status).toBe(204);
		expect((await api('users/show', { userId: staff.id }, observer)).body.isStaff).toBe(true);
		expect((await api('admin/roles/assign', { ...params, userId: bob.id }, staff)).body).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
		const note = await post(alice, { text: '帖子' });
		const comment = await post(alice, { text: '回复', replyId: note.id });
		for (const noteId of [comment.id, note.id]) expect((await api('notes/delete', { noteId }, staff)).status).toBe(204);
		expect((await api('admin/roles/unassign', params, rootUser)).status).toBe(204);
		expect((await api('users/show', { userId: staff.id }, observer)).body.isStaff).toBe(false);
	});

	test('only the creator can administer the site and only manual staff roles can be created', async () => {
		const denied = { status: 403, body: { error: { code: 'ACCESS_DENIED', kind: 'permission' } } };
		const params: Misskey.entities.AdminRolesCreateRequest = {
			name: 'Team', description: '', color: null, iconUrl: null, target: 'manual', condFormula: {},
			isPublic: false, isModerator: false, isAdministrator: false, asBadge: false,
			canEditMembersByModerator: false, displayOrder: 0, policies: {},
		};
		for (const target of ['manual', 'conditional'] as const) {
			expect(await api('admin/roles/create', { ...params, target, isAdministrator: true }, rootUser)).toMatchObject(denied);
		}
		expect(await api('admin/roles/create', { ...params, target: 'conditional', isModerator: true }, rootUser)).toMatchObject(denied);
		const member = await signup();
		const ordinary = await role(rootUser);
		expect((await api('admin/roles/assign', { roleId: ordinary.id, userId: member.id }, rootUser)).status).toBe(204);
		for (const permissions of [{ isAdministrator: true }, { isModerator: true }]) {
			expect(await api('admin/roles/update', { roleId: ordinary.id, ...permissions }, rootUser)).toMatchObject(denied);
		}
		const staff = await role(rootUser, { isModerator: true });
		expect(await api('admin/roles/update', { roleId: staff.id, target: 'conditional' }, rootUser)).toMatchObject(denied);
		expect((await api('i', {}, member)).body).toMatchObject({ isAdmin: false, isModerator: false });
	});

	test('legacy grants retain ordinary policies without granting admin or automatic staff access', async ({ onTestFinished }) => {
		// The owner signed up as @root. A later account named @admin has no special status.
		const member = (await api('admin/accounts/create', { username: 'admin', password: 'test' }, rootUser)).body;
		expect(member).toMatchObject({ isAdmin: false, isModerator: false });
		const roleId = idService.gen();
		const now = new Date();
		const roles = db.getRepository(MiRole);
		const events = new GlobalEventService(loadConfig(), redis);
		const legacy = await roles.save({
			id: roleId, name: 'Legacy admin', description: '', updatedAt: now, lastUsedAt: now, isAdministrator: true,
			target: 'manual', canEditMembersByModerator: true, policies: { canPublicNote: { priority: 1, useDefault: false, value: false } },
		});
		const automatic = await roles.save({
			id: idService.gen(), name: 'Automatic staff', description: '', updatedAt: now, lastUsedAt: now,
			isModerator: true, target: 'conditional', condFormula: { id: idService.gen(), type: 'roleAssignedTo', roleId },
			policies: { pinLimit: { priority: 1, useDefault: false, value: 3 } },
		});
		const userId = member.id;
		const assignments = db.getRepository(MiRoleAssignment);
		const grant = await assignments.save({ id: idService.gen(), userId, roleId, expiresAt: null });
		onTestFinished(async () => {
			await roles.delete([roleId, automatic.id]);
			events.publishInternalEvent('userRoleUnassigned', grant);
			events.publishInternalEvent('roleDeleted', automatic);
			events.publishInternalEvent('roleDeleted', legacy);
		});
		// Refresh the running server's caches and verify both roles actually took effect.
		events.publishInternalEvent('roleCreated', legacy);
		events.publishInternalEvent('roleCreated', automatic);
		events.publishInternalEvent('userRoleAssigned', grant);
		await vi.waitFor(async () => {
			expect((await api('i', {}, member)).body).toMatchObject({
				isAdmin: false, isModerator: false, isStaff: false, policies: { canPublicNote: false, pinLimit: 3 },
			});
		});
		expect((await api('admin/show-user', { userId }, rootUser)).body).toMatchObject({ isAdministrator: false, isModerator: false });
		for (const state of ['admin', 'root'] as const) {
			expect((await api('admin/show-users', { state }, rootUser)).body.map(u => u.id)).toEqual([rootUser.id]);
		}
		const team = (await api('admin/show-users', { state: 'adminOrModerator', limit: 100 }, rootUser)).body.map(u => u.id);
		expect(team).toContain(rootUser.id);
		expect(team).not.toContain(userId);
		expect((await api('admin/show-user', { userId: alice.id }, member)).status).toBe(403);
		expect((await api('admin/update-verification', { userId, revision: null, kind: 'official', description: 'Test' }, member)).status).toBe(403);
		expect((await api('admin/accounts/create', { username: 'anotheruser', password: 'test' }, member)).body).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
		const denied = { status: 403, body: { error: { code: 'ACCESS_DENIED', kind: 'permission' } } };
		expect(await api('admin/roles/update', { roleId, isAdministrator: false }, rootUser)).toMatchObject(denied);
		expect(await api('admin/roles/update', { roleId: automatic.id, target: 'manual' }, rootUser)).toMatchObject(denied);
		expect(await api('admin/roles/delete', { roleId }, rootUser)).toMatchObject(denied);
		expect((await api('admin/roles/assign', { roleId, userId: bob.id }, rootUser)).body).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
		expect((await api('admin/roles/assign', { roleId: automatic.id, userId: bob.id }, rootUser)).body).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
		expect((await api('admin/roles/unassign', { roleId, userId }, rootUser)).body).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
		expect(await assignments.existsBy({ roleId, userId })).toBe(true);
	});

	test('profile display requires earned public achievements, independently of roles', async () => {
		const member = await signup({ username: 'honorsmember' });
		const userId = member.id;
		const badge = await role(rootUser, { asBadge: true, name: 'Legacy role', isPublic: true });
		await api('admin/roles/assign', { userId, roleId: badge.id }, rootUser);
		const show = async () => (await api('users/show', { userId }, bob)).body;
		const worn = async () => (await show()).displayedAchievements?.map(item => item.name);
		expect(await worn()).toEqual([]);
		expect((await show()).badgeRoles).toEqual([]);
		type Name = Misskey.entities.AchievementName;
		const save = (worn: Name[], revision: string | null = null, hidden: Name[] = []) =>
			api('i/update-honors', { worn, revision, hidden }, member);
		expect((await save(['notes1'])).status).toBe(400);
		expect((await save([], null, ['notes10'])).status).toBe(400);
		for (const name of ['notes10', 'login100', 'followers100', 'following100', 'collectAchievements30', 'myNoteFavorited1', 'passedSinceAccountCreated1'] as const) {
			expect((await api('i/claim-achievement', { name }, member)).status).toBe(400);
		}
		await post(member, { text: '初めての投稿' });
		const names: Name[] = ['notes1', 'profileFilled', 'tutorialCompleted', 'noteFavorited1'];
		await Promise.all([...names, ...names].map(name => api('i/claim-achievement', { name }, member)));
		expect((await api('i/claim-achievement', { name: 'notes1' }, member)).status).toBe(204);
		expect((await save(names)).status).toBe(400);
		expect((await save(['notes1', 'notes1'])).status).toBe(400);
		expect((await save(['notes1'], null, ['notes1'])).status).toBe(400);
		const order: Name[] = ['tutorialCompleted', 'profileFilled', 'notes1'];
		const saved = await save(order);
		expect(saved.status).toBe(200);
		expect(await worn()).toEqual(order);
		expect(saved.body.roles.some(row => row.id === badge.id)).toBe(true);
		expect((await save([])).status).toBe(400);
		await api('admin/roles/unassign', { userId, roleId: badge.id }, rootUser);
		expect(await worn()).toEqual(order);
		const hidden = await save(['profileFilled'], saved.body.honorSettings!.revision, ['notes1']);
		expect(await worn()).toEqual(['profileFilled']);
		const app = { token: await createAppToken(member, ['read:notifications']) };
		expect((await api('users/achievements', { userId })).status).toBe(401);
		for (const viewer of [observer, bob, app]) {
			const result = (await api('users/achievements', { userId }, viewer)).body;
			expect(result.map(item => item.name)).not.toContain('notes1');
		}
		expect((await api('users/achievements', { userId }, member)).body).toHaveLength(4);
		const self = (await api('users/show', { userId }, app)).body;
		expect(self).not.toHaveProperty('honorSettings');
		expect(self).not.toMatchObject({ achievements: expect.arrayContaining([expect.objectContaining({ name: 'notes1' })]) });
		expect((await api('users/show', { userIds: [userId] }, app)).body[0]).not.toMatchObject({
			achievements: expect.arrayContaining([expect.objectContaining({ name: 'notes1' })]),
		});
		const cleared = await save([], hidden.body.honorSettings!.revision);
		expect(cleared.status).toBe(200);
		expect(await worn()).toEqual([]);
		expect((await api('users/achievements', { userId }, observer)).body).toHaveLength(4);
	});

	test('verification is local, administrator-only, versioned and independent of roles', async () => {
		const target = await signup({ username: 'verifiedreader' });
		const userId = target.id;
		const params = { userId, revision: null, kind: 'personal', description: '插画师' } as const;
		const show = async () => (await api('users/show', { userId }, observer)).body;
		const list = async () => (await api('admin/show-users', { state: 'verified', origin: 'local' }, rootUser)).body;
		const token = await createAppToken(rootUser, ['write:admin:meta']);
		expect((await api('admin/update-verification', params, target)).status).not.toBe(204);
		expect((await api('admin/update-verification', params, { token })).status).not.toBe(204);
		expect((await api('admin/update-verification', { ...params, description: '  ' }, rootUser)).status).toBe(400);
		expect((await api('admin/update-verification', params, rootUser)).status).toBe(204);
		const current = async () => (await api('users/show', { userId }, rootUser)).body.verificationRevision ?? null;
		const original = await current();
		const first = (await show()).verification!;
		expect((await show()).verificationRevision).toBeUndefined();
		expect(first).toMatchObject({ kind: 'personal', description: '插画师' });
		expect((await list()).some(user => user.id === userId)).toBe(true);
		for (const kind of ['organization', 'official'] as const) {
			const revision = await current();
			expect((await api('admin/update-verification', { ...params, kind, revision }, rootUser)).status).toBe(204);
			const profile = await show();
			expect(profile.verification?.kind).toBe(kind);
			expect(profile.isStaff).toBe(false);
			expect((await api('i', {}, target)).body.isModerator).toBe(false);
		}
		expect((await api('i', {}, target)).body.isAdmin).toBe(false);
		expect((await api('admin/update-verification', { ...params, revision: original, kind: 'revoke' }, rootUser)).status).toBe(400);
		const revision = await current();
		expect((await api('admin/update-verification', { ...params, revision, kind: 'revoke', description: '' }, rootUser)).status).toBe(204);
		expect((await show()).verification).toBeNull();
		expect((await api('admin/update-verification', params, rootUser)).status).toBe(400);
		expect(await current()).not.toBeNull();
		expect((await list()).some(user => user.id === userId)).toBe(false);
	});

	test('gallery series are author-scoped and require credit on reposts', async () => {
		const creation = { kind: 'comic', rights: 'repost', credit: '作者', series: '夜行', work: '星海', character: '星海_澪', spoiler: true } as const;
		const fileIds = [(await uploadFile(alice)).body!.id];
		const params = { title: '第一章', creation, fileIds };
		expect((await api('gallery/posts/create', { ...params, creation: { ...creation, credit: ' ' } }, alice)).status).toBe(400);
		const first = (await api('gallery/posts/create', params, alice)).body;
		expect(first.creation).toEqual(creation);
		expect((await api('gallery/posts/update', { postId: first.id, title: '修改' }, bob)).status).toBe(400);
		const last = (await api('gallery/posts/create', { ...params, title: '第二章' }, alice)).body;
		await api('gallery/posts/create', { ...params, fileIds: [(await uploadFile(bob)).body!.id] }, bob);
		const series = { userId: alice.id, series: '夜行' };
		expect((await api('users/gallery/posts', series, observer)).body.map(p => p.id)).toEqual([last.id, first.id]);
		expect((await api('users/gallery/posts', { ...series, sinceId: first.id }, observer)).body[0].id).toBe(last.id);
		expect((await api('gallery/posts', { topic: '星海_澪' }, observer)).body).toHaveLength(3);
		expect((await api('gallery/posts/update', { postId: first.id, title: '新标题' }, alice)).body.creation).toEqual(creation);
		expect((await api('gallery/posts/update', { postId: first.id, creation: { ...creation, credit: '' } }, alice)).status).toBe(400);
	});

	test('portfolio curation separates pins, selected works, covers and series order', async () => {
		const fileIds = [(await uploadFile(alice)).body!.id, (await uploadFile(alice)).body!.id];
		const creation = { kind: 'photo', rights: 'original', credit: '', series: '散步', work: '', character: '', spoiler: false } as const;
		const params = { title: '散步', fileIds };
		const first = (await api('gallery/posts/create', { ...params, creation: { ...creation, pinned: true, seriesOrder: 2, coverId: fileIds[1] } }, alice)).body;
		const last = (await api('gallery/posts/create', { ...params, creation: { ...creation, showcase: true, seriesOrder: 1 } }, alice)).body;
		expect(first.fileIds).toEqual(fileIds);
		expect(first.creation?.coverId).toBe(fileIds[1]);
		const query = { userId: alice.id, series: creation.series, limit: 1 };
		const page = async (order: 'portfolio' | 'showcase' | 'series', cursor = {}) => (await api('users/gallery/posts', { ...query, order, ...cursor }, observer)).body[0]?.id;
		expect(await page('portfolio')).toBe(first.id);
		expect(await page('portfolio', { untilId: first.id })).toBe(last.id);
		expect(await page('showcase')).toBe(last.id);
		expect(await page('series', { sinceId: '0' })).toBe(last.id);
		expect(await page('series', { sinceId: last.id })).toBe(first.id);
		expect(await page('series', { untilId: first.id })).toBe(last.id);
		expect((await api('gallery/posts/update', { postId: first.id, creation: { ...creation, coverId: last.id } }, alice)).status).toBe(400);
		expect((await api('gallery/posts/update', { postId: first.id, fileIds: [fileIds[0]] }, alice)).body.creation?.coverId).toBeUndefined();
		expect((await api('gallery/posts/update', { postId: first.id, creation }, bob)).status).toBe(400);
	});

	test('portfolio filters work before paging and private saves remain separate from likes', async () => {
		const fileIds = [(await uploadFile(alice)).body!.id];
		const creation = { kind: 'cos', rights: 'original', credit: '', series: '', work: '', character: '', spoiler: false } as const;
		const params = { title: '春日', creation, fileIds };
		const first = (await api('gallery/posts/create', params, alice)).body;
		await api('gallery/posts/create', { ...params, creation: { ...creation, kind: 'photo' } }, alice);
		const last = (await api('gallery/posts/create', params, alice)).body;
		const filter = { kind: 'cos', userId: alice.id, limit: 1 } as const;
		expect((await api('users/gallery/posts', { ...filter, excludeId: last.id }, bob)).body[0].id).toBe(first.id);
		expect((await api('gallery/posts', { kind: 'cos', untilId: last.id, limit: 1 }, bob)).body[0].id).toBe(first.id);
		await api('gallery/posts/like', { postId: first.id }, observer);
		await api('gallery/posts/like', { postId: last.id }, observer);
		await api('gallery/posts/like', { postId: first.id }, bob);
		const ranked = (await api('gallery/featured', { kind: 'cos', limit: 1 }, bob)).body;
		expect(ranked[0].id).toBe(first.id);
		expect((await api('gallery/featured', { kind: 'cos', untilId: first.id }, bob)).body[0].id).toBe(last.id);
		expect((await api('gallery/featured', { kind: 'photo' }, bob)).body).toEqual([]);
		await api('gallery/posts/unlike', { postId: first.id }, bob);
		const entry = { scope: ['client', 'community', 'gallery_saved'], key: first.id };
		await api('i/registry/set', { ...entry, value: true }, bob);
		const saved = { saved: true };
		const items = (await api('i/gallery/posts', saved, bob)).body;
		expect(items.map(item => item.id)).toEqual([first.id]);
		expect(items[0].isLiked).toBe(false);
		expect((await api('i/gallery/posts', saved, observer)).body).toEqual([]);
		const token = await createAppToken(bob, ['read:gallery']);
		expect((await api('i/gallery/posts', saved, { token })).body).toEqual([]);
		await api('i/registry/remove', entry, bob);
		expect((await api('i/gallery/posts', saved, bob)).body).toEqual([]);
	});

	test('gallery discovery separates cold starts from popular works and respects visibility', async () => {
		const artist = await signup();
		const fileIds = [(await uploadFile(artist)).body!.id];
		const creation = { kind: 'art', rights: 'original', credit: '', series: '', work: '青空', character: '', spoiler: false } as const;
		const params = { title: '青空', creation, fileIds };
		const first = (await api('gallery/posts/create', params, artist)).body;
		const find = async (discovery: 'picks' | 'day', viewer = bob) => (await api('gallery/posts', { discovery, topic: '青空' }, viewer)).body.map(item => item.id);
		expect(await find('picks')).toEqual([first.id]);
		expect(await find('picks', artist)).toEqual([]);
		expect(await find('day')).toEqual([]);
		await api('gallery/posts/like', { postId: first.id }, observer);
		const fresh = (await api('gallery/posts/create', params, artist)).body;
		await api('gallery/posts/create', { ...params, isSensitive: true }, artist);
		await api('gallery/posts/create', { ...params, creation: { ...creation, spoiler: true } }, artist);
		await api('gallery/posts/create', { ...params, creation: { ...creation, rights: 'repost', credit: '出处' } }, artist);
		expect(await find('day')).toEqual([first.id]);
		expect(await find('picks')).toEqual([fresh.id]);
		await api('blocking/create', { userId: artist.id }, observer);
		expect(await find('picks', observer)).toEqual([]);
		const users = db.getRepository(MiUser);
		await users.update(artist.id, { verification: { kind: 'official', revision: '1', description: 'staff' } });
		expect(await find('day')).toEqual([]);
		await users.update(artist.id, { verification: null });
		await api('i/update', { isExplorable: false }, artist);
		expect(await find('picks')).toEqual([]);
	});

	test('series updates only count new posts for the saving account and clear on read or removal', async () => {
		const scope = ['client', 'community', 'gallery_series'];
		const value = { userId: alice.id, series: '晚霞' };
		const key = alice.id + ':晚霞';
		const creation = { kind: 'comic', rights: 'original', credit: '', series: value.series, work: '', character: '', spoiler: false } as const;
		const params = { title: '连载', creation, fileIds: [(await uploadFile(alice)).body!.id] };
		await api('gallery/posts/create', params, alice);
		await api('i/registry/set', { key, scope, value }, bob);
		const updates = async () => (await api('i/gallery/updates', {}, bob)).body;
		expect(await updates()).toEqual([]);
		const post = (await api('gallery/posts/create', params, alice)).body;
		expect(await updates()).toEqual([{ ...value, username: 'alice', postId: post.id }]);
		expect((await api('i/gallery/updates', {}, alice)).body).toEqual([]);
		const token = await createAppToken(bob, ['read:account']);
		expect((await api('i/gallery/updates', {}, { token })).body).toEqual([]);
		await api('i/registry/set', { key, scope: ['client', 'community', 'gallery_seen'], value: { postId: post.id } }, bob);
		expect(await updates()).toEqual([]);
		await api('gallery/posts/create', params, alice);
		const latest = await updates();
		expect(latest).toHaveLength(1);
		await api('i/registry/set', { key: '*', scope: ['client', 'community', 'gallery_seen'], value: { postId: latest[0].postId } }, bob);
		expect(await updates()).toEqual([]);
		await api('gallery/posts/create', params, alice);
		expect(await updates()).toHaveLength(1);
		await api('i/registry/remove', { key, scope }, bob);
		expect(await updates()).toEqual([]);
	});

	test('discussion candidates require sign-in, public originals, distinct authors and live visibility', async () => {
		const reader = await signup();
		const author = await signup();
		const params = { discussions: true };
		const list = async () => {
			const result = await api('notes/featured', params, reader);
			expect(result.status).toBe(200);
			return result.body.filter(n => n.userId === author.id).map(n => n.id);
		};
		const first = await post(author, { text: '大家最喜欢哪款独立游戏？' });
		await post(author, { text: '今年的春季动画里有哪些特别的作品？' });
		await post(author, { text: '我想讨论一个秘密话题？', visibility: 'followers' });
		await post(author, { text: '我想讨论一个秘密话题？', cw: 'spoiler' });
		await post(author, { text: 'https://example.org/123456789012345678901234567890123456' });
		expect((await api('notes/featured', params)).status).not.toBe(200);
		expect(await list()).toEqual([first.id]);
		await api('blocking/create', { userId: author.id }, reader);
		expect(await list()).toEqual([]);
	});

	test('personal discussions match subscriptions, follows and the exact library work only for the viewer', async () => {
		const reader = await signup();
		const other = await signup();
		const author = await signup();
		const preferred = await post(author, { text: '哪一部动画最适合周末看？ #春日动画' });
		const recent = await post(await signup(), { text: '哪一部动画最适合周末看？ #春日动画续篇' });
		const first = async (viewer: { token: string } = reader, personalize = true) => {
			const result = await api('notes/featured', { discussions: true, personalize, limit: 50 }, viewer);
			expect(result.status).toBe(200);
			return result.body.find(row => row.id === preferred.id || row.id === recent.id)?.id;
		};
		expect(await first()).toBe(recent.id);
		const sub = { scope: ['client', 'community', 'topics'], key: 'tag:春日动画' };
		await api('i/registry/set', { ...sub, value: '春日动画' }, reader);
		expect(await first()).toBe(preferred.id);
		expect(await first(other)).toBe(recent.id);
		expect(await first(reader, false)).toBe(recent.id);
		expect(await first({ token: await createAppToken(reader, ['read:account']) })).toBe(recent.id);
		await api('i/registry/remove', sub, reader);
		await api('following/create', { userId: author.id }, reader);
		expect(await first()).toBe(preferred.id);
		await api('following/delete', { userId: author.id }, reader);
		expect(await first()).toBe(recent.id);
		const { interestRevision, interestCategories } = (await api('admin/meta', {}, rootUser)).body;
		const category = { id: 'anime', parent: '', name: '动漫', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
			works: [{ tag: '春日动画', characters: [], episodes: 0, description: '', featured: false }] };
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser)).status).toBe(204);
		try {
			const [{ id: workId }] = await db.query("SELECT id FROM community_work WHERE tag = '春日动画' AND visible");
			expect((await api('works/rate', { workId, score: 0, review: '', version: null, spoiler: false, status: 'want' }, reader)).status).toBe(200);
			expect(await first()).toBe(preferred.id);
			expect(await first(other)).toBe(recent.id);
		} finally {
			const meta = (await api('admin/meta', {}, rootUser)).body;
			await api('admin/update-meta', { interestRevision: meta.interestRevision, interestCategories: interestCategories ?? [] }, rootUser);
		}
	});

	test('editorial has no extra posting cooldown and allows replies and private posts', async () => {
		const author = await signup({ username: 'movie' });
		await db.getRepository(MiUser).update(author.id, { verification: { kind: 'official', revision: '1', description: 'cinema' } });
		const create = (text: string) => api('notes/create', { text }, author);
		const first = await post(author, { text: '今天推荐的第一部电影是什么？' });
		await create('second');
		const responses = await Promise.all([create('third'), create('fourth')]);
		expect(responses.map(r => r.status)).toEqual([200, 200]);
		expect((await api('notes/create', { text: 'reply', replyId: first.id }, author)).status).toBe(200);
		expect((await api('notes/create', { text: 'personal', visibility: 'followers' }, author)).status).toBe(200);
		expect((await api('notes/featured', { discussions: true }, observer)).body.some(n => n.userId === author.id)).toBe(false);
	});

	test('mixes official and community creators before pagination without hiding interest matches', async () => {
		const viewer = await signup();
		const users = db.getRepository(MiUser);
		const ids: string[] = [];
		const interests = ['夜空绘画'];
		for (let i = 0; i < 6; i++) {
			const author = await signup();
			ids.push(author.id);
			await post(author, { text: '#夜空绘画' });
			await users.update(author.id, {
				updatedAt: new Date(),
				verification: i >= 4 ? { kind: 'official', revision: '1', description: 'staff' } : null,
			});
		}
		const read = async (offset: number, strict: boolean) => {
			const response = await api('users/discovery', { limit: 3, offset, onlyInterests: strict, interests: strict ? interests : [] }, viewer);
			expect(response.status).toBe(200);
			return response.body.map(item => item.user.id);
		};
		expect(await read(0, true)).toEqual([ids[3], ids[2], ids[5]]);
		expect(await read(3, true)).toEqual([ids[1], ids[0], ids[4]]);
		expect(await read(0, false)).toEqual([ids[3], ids[2], ids[5]]);
		await api('blocking/create', { userId: ids[3] }, viewer);
		expect(await read(0, true)).toEqual([ids[2], ids[1], ids[5]]);
	});

	test('discovers recent original work ahead of profiles and popular accounts and rechecks visibility', async () => {
		const viewer = await signup();
		const artist = await signup();
		const fan = await signup();
		const popular = await signup();
		const users = db.getRepository(MiUser);
		const interests = ['夏夜速写'];
		const list = async (onlyInterests = false, offset = 0) => {
			const result = await api('users/discovery', { interests, onlyInterests, limit: 20, offset }, viewer);
			expect(result.status).toBe(200);
			return result.body;
		};
		await users.update(popular.id, { updatedAt: new Date(), followersCount: 500 });
		await users.update(fan.id, { updatedAt: new Date(0), tags: interests });
		const first = await post(artist, { text: '#夏夜速写 车站' });
		const second = await post(artist, { text: '#夏夜速写 灯塔' });
		await post(artist, { text: '#夏夜速写 $[replyVisible hidden]' });
		await post(artist, { text: '#夏夜速写', cw: 'spoiler' });
		await post(artist, { text: '#夏夜速写', visibility: 'followers' });
		await users.update(artist.id, { updatedAt: new Date(0) });
		const result = await list();
		expect(result[0]).toMatchObject({ user: { id: artist.id }, tag: interests[0], note: { id: second.id } });
		expect(result[1]).toMatchObject({ user: { id: fan.id }, tag: interests[0], note: null });
		// Other tests may already have supplied more than one page of original authors.
		for (let page = 1; !result.some(item => item.user.id === popular.id) && page <= 5 && result.length === page * 20; page++) {
			result.push(...await list(false, result.length));
		}
		expect(result.find(item => item.user.id === popular.id)).toMatchObject({ tag: null, note: null });
		expect(await list(true)).toHaveLength(2);
		await api('notes/delete', { noteId: second.id }, artist);
		expect((await list(true))[0].note?.id).toBe(first.id);
		await users.update(artist.id, { isExplorable: false });
		expect((await list(true)).map(item => item.user.id)).toEqual([fan.id]);
		await users.update(artist.id, { isExplorable: true });
		await db.getRepository(MiNote).update(first.id, { visibility: 'followers' });
		await api('blocking/create', { userId: fan.id }, viewer);
		expect(await list(true)).toEqual([]);
		expect((await api('users/discovery', { interests })).status).not.toBe(200);
	});

	test('topic matches exclude private and folded posts, unrelated users and mutes', async () => {
		const viewer = await signup({ username: 'viewer' });
		const fan = await signup({ username: 'fan' });
		const matches = async () => (await api('users/recommendation', { interests: ['星海_澪'], onlyInterests: true }, viewer)).body.map(user => user.id);
		await api('i/update', { name: 'fan' }, fan);
		await post(fan, { text: '#星海_澪', visibility: 'followers' });
		await post(fan, { text: '#星海_澪', cw: 'spoiler' });
		expect(await matches()).toEqual([]);
		await post(fan, { text: '#星海_澪' });
		expect(await matches()).toEqual([fan.id]);
		const users = db.getRepository(MiUser);
		await users.update(fan.id, { makeNotesHiddenBefore: 1 });
		expect(await matches()).toEqual([]);
		await users.update(fan.id, { makeNotesHiddenBefore: null, makeNotesFollowersOnlyBefore: 1 });
		expect(await matches()).toEqual([]);
		await users.update(fan.id, { makeNotesFollowersOnlyBefore: null });
		expect(await matches()).toEqual([fan.id]);
		await api('mute/create', { userId: fan.id }, viewer);
		expect(await matches()).toEqual([]);
	});

	test('interest categories are admin-managed and hidden branches stay out of public metadata', async () => {
		const parent = { id: 'screen', parent: '', name: '影视', icon: 'video', cover: '', topics: ['影视'], keywords: [], hidden: true, featured: true, home: false };
		const child = { ...parent, id: 'film', parent: 'screen', name: '电影', hidden: false };
		const work = { episodes: 12, tag: '星海', characters: ['澪'], description: 'OST' };
		const music = { ...parent, works: [work], id: 'music', name: '音乐', hidden: false };
		const interestCategories = [parent, child, music];
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		expect((await api('admin/update-meta', { interestCategories }, alice)).status).toBe(403);
		expect((await api('admin/meta', {}, alice)).status).toBe(403);
		expect((await api('admin/update-meta', { interestCategories: [child], interestRevision }, rootUser)).status).toBe(400);
		expect((await api('admin/update-meta', { interestCategories: [parent, parent], interestRevision }, rootUser)).status).toBe(400);
		for (const tag of ['星海_澪', 'A B', '星海', '星海_EP1']) {
			expect((await api('admin/update-meta', { interestRevision, interestCategories: [{ ...music, works: [work, { ...work, tag }] }] }, rootUser)).status).toBe(400);
		}
		const saves = await Promise.all([0, 1].map(() => api('admin/update-meta', { interestCategories, interestRevision }, rootUser)));
		expect(saves.map(result => result.status).sort()).toEqual([204, 400]);
		expect((await api('admin/meta', {}, rootUser)).body.interestCategories).toEqual(interestCategories);
		expect((await api('meta', { detail: true })).body.interestCategories).toEqual([music]);
		const latest = (await api('admin/meta', {}, rootUser)).body;
		expect((await api('admin/update-meta', { interestCategories: [], interestRevision: latest.interestRevision }, rootUser)).status).toBe(204);
		expect((await api('meta', { detail: true })).body.interestCategories).toEqual([]);
	});

	test('archiving a channel disables the activity without falling back to the first tag', async () => {
		const channel = (await api('channels/create', { name: '绘画交流' }, alice)).body;
		const eventTarget = 'channel:' + channel.id;
		const event = { title: '【活动】【绘画】夏天', text: '#other', imageUrl: 'https://example.test/art.jpg', silence: true, eventTarget };
		const { id } = (await api('admin/announcements/create', event, rootUser)).body;
		const detail = async () => (await api('announcements/show', { announcementId: id }, observer)).body;
		expect(await detail()).toMatchObject({ eventActive: true, eventTarget });
		await api('channels/update', { channelId: channel.id, isArchived: true }, alice);
		expect(await detail()).toMatchObject({ eventActive: false, eventTarget: 'unavailable' });
		await api('admin/announcements/update', { id, isActive: false }, rootUser);
		expect((await detail()).imageUrl).toBe(event.imageUrl);
		expect((await api('admin/announcements/update', { id, isActive: true }, rootUser)).status).toBe(400);
	});

	test('catalogue preserves topic identity and excludes withdrawn and hidden works', async () => {
		const category = { id: 'anime', parent: '', name: '动画', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false };
		const work = { tag: 'ＡＢＣ', title: '夏天', aliases: 'Summer_100%', episodes: 2, total: 12, description: '', characters: ['小满'], featured: true };
		const save = async (hidden: boolean, entry: typeof work | null) => {
			const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
			return (await api('admin/update-meta', {
				interestRevision,
				interestCategories: [{ ...category, hidden }, { ...category, id: 'cn', parent: 'anime', name: '国创', works: entry ? [entry] : [] }],
			}, rootUser)).status;
		};
		expect(await save(false, { ...work, total: 1 })).toBe(400);
		expect(await save(false, work)).toBe(204);
		const result = (await api('works/search', { query: 'Ｓｕｍｍｅｒ_100%', category: 'anime', featured: true }, observer)).body;
		expect((await api('works/search', { query: '\0' }, observer)).status).toBe(400);
		expect((await api('works/search', { category: '\0' }, observer)).status).toBe(400);
		expect(result).toHaveLength(1);
		expect((await api('works/search', { query: '小满 夏天' }, observer)).body).toEqual(result);
		expect((await api('works/search', { query: '《夏天》' }, observer)).body).toEqual(result);
		expect((await api('works/search', { query: '《夏天》（2020）' }, observer)).body).toEqual([]);
		const workId = result[0].id;
		expect(result[0]).toMatchObject({ tag: 'abc', title: work.title, total: 12, episodes: 2 });
		expect(result[0]).not.toHaveProperty('searchText');
		expect((await api('works/search', { query: '小满' }, observer)).body).toEqual(result);
		expect((await api('works/search', { query: '小%' }, observer)).body).toEqual([]);
		expect((await api('works/search', { offset: 1 }, observer)).body).toEqual([]);
		const event = { title: '【活动】【影视】夏天', text: '#other #Summer', imageUrl: null, silence: true, eventTarget: 'work:' + workId + ':2' };
		for (const eventTarget of ['topic:abc_ep3', 'channel:unknown', 'work:' + workId + ':3', 'topic:foo #bar']) {
			expect((await api('admin/announcements/create', { ...event, eventTarget }, rootUser)).status).toBe(400);
		}
		const { id } = (await api('admin/announcements/create', event, rootUser)).body;
		const detail = async () => (await api('announcements/show', { announcementId: id }, observer)).body;
		expect(await detail()).toMatchObject({ eventActive: true, eventTarget: 'episode:abc_ep2' });
		expect((await api('admin/announcements/update', { id, eventTarget: 'work:' + workId + ':4' }, rootUser)).status).toBe(400);
		expect(await save(true, work)).toBe(204);
		expect(await detail()).toMatchObject({ eventActive: false, eventTarget: 'unavailable' });
		expect((await api('admin/announcements/update', { id, isActive: false }, rootUser)).status).toBe(204);
		expect((await api('works/search', {}, observer)).body).toEqual([]);
		expect((await api('works/show', { workId }, observer)).status).toBe(400);
		expect(await save(false, { ...work, title: '夏天 2' })).toBe(204);
		expect((await api('works/show', { workId }, observer)).body).toMatchObject({ title: '夏天 2', tag: 'abc' });
		expect(await detail()).toMatchObject({ eventActive: false, eventTarget: 'episode:abc_ep2' });
		expect(await save(false, null)).toBe(204);
		expect((await api('works/show', { workId }, observer)).status).toBe(400);
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		expect((await api('admin/update-meta', {
			interestRevision,
			interestCategories: [{ ...category, id: 'tv', name: '电视剧', works: [{ ...work, tag: '海港剧场', title: '海港剧场' }] }],
		}, rootUser)).status).toBe(204);
		const drama = (await api('works/search', { query: '海港剧场' }, observer)).body[0];
		const second = await api('admin/announcements/create', { ...event, title: '【活动】海港剧场', eventTarget: 'work:' + drama.id + ':1' }, rootUser);
		expect((await api('announcements/show', { announcementId: second.body.id }, observer)).body.eventTarget).toBe('episode:海港剧场_ep1');
		expect(await save(false, null)).toBe(204);
	});

	test('catalogue sync is admin-only and checks categories before enabling', async () => {
		const options = { provider: 'bangumi', enabled: true, hours: 6, keywords: '' } as const;
		expect((await api('admin/work-sync', {}, alice)).status).toBe(403);
		expect((await api('admin/update-work-sync', options, alice)).status).toBe(403);
		expect((await api('admin/update-work-sync', { ...options, provider: 'neodb' }, rootUser)).status).toBe(400);
		expect((await api('admin/update-work-sync', { ...options, hours: 0 }, rootUser)).status).toBe(400);
		expect((await api('admin/update-work-sync', { ...options, enabled: false }, rootUser)).status).toBe(204);
		expect((await api('admin/work-sync', {}, rootUser)).body[0]).toMatchObject({ enabled: false, nextRun: null });
	});

	// Multiple sync rounds include the real inter-request delays for schedules.
	test('sync rotates, refreshes by source, respects pauses and hides sensitive titles', async () => {
		const category = { id: 'anime', parent: '', name: '动画', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false };
		const save = async (hidden: boolean) => {
			const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
			expect((await api('admin/update-meta', { interestRevision, interestCategories: [{ ...category, hidden }] }, rootUser)).status).toBe(204);
		};
		await save(false);
		const subject = { type: 2, id: 101, name_cn: '春天', eps: 13, nsfw: false, rating: { score: 8 } };
		const repo = db.getRepository(MiWorkSync);
		let pause = false;
		const { today } = (await api('works/calendar', {}, alice)).body;
		let wrongSubject = false;
		let dates = [today, today];
		let offline = false;
		const service = new WorkSyncService(db, {
			async send(url: string) {
				if (url.endsWith('/101/characters')) return { json: async () => [{ id: 88, type: 1, relation: '主角', actors: [{ id: 12, name: '青空声优' }] }] };
				if (url.endsWith('/characters/88')) return { json: async () => ({ id: 88, type: 1, name: '若葉', nsfw: false }) };
				if (url.includes('/v0/episodes?')) {
					if (offline) throw new Error('offline');
					const data = dates.map((airdate, i) => ({ ep: i + 3, name_cn: '重逢', airdate, type: 0, subject_id: subject.id }));
					if (data.length === 2) data.push({ ep: 5, name_cn: '出发', airdate: '2099', type: 0, subject_id: subject.id });
					return { json: async () => ({ total: data.length, offset: 0, data }) };
				}
				if (wrongSubject && !url.endsWith('/calendar')) return { json: async () => ({ ...subject, id: 102, nsfw: true }) };
				if (pause) await repo.update({ provider: 'bangumi' }, { revision: randomUUID(), enabled: false });
				return { json: async () => url.endsWith('/calendar') ? [{ items: [subject] }] : subject };
			},
		} as unknown as HttpRequestService, redis);
		const run = async () => {
			await repo.upsert({ provider: 'bangumi', enabled: true, hours: 6, keywords: '', nextRun: new Date(0), revision: randomUUID() }, ['provider']);
			await Promise.all([service.run(), service.run()]);
		};
		const search = async () => (await api('works/search', { query: '春天' }, observer)).body;
		try {
			await run();
			const [work] = await search();
			expect(work).toMatchObject({ title: '春天', total: 13, episodes: 0, sourceUrl: 'https://bgm.tv/subject/101' });
			expect(work).not.toHaveProperty('rating');
			expect((await repo.findOneByOrFail({ provider: 'bangumi' })).history).toHaveLength(1);
			const scope = ['client', 'community', 'work_calendar'];
			await api('i/registry/set', { scope, key: work.id, value: true }, alice);
			const calendar = async () => (await api('works/calendar', { workId: work.id }, alice)).body.items[0];
			const detail = async () => (await api('works/show', { workId: work.id }, observer)).body;
			expect((await detail()).cast).toEqual([]);
			// Existing character links stay readable even though sync no longer fetches cast.
			const legacy = [{ id: 88, name: '若葉', original: '', summary: '', image: '', main: true, actors: [{ key: 'bgm-12', name: '青空声优', image: '' }] }];
			await db.query('UPDATE community_work SET "castData" = $2, "castIds" = $3, "castSearch" = $4 WHERE id = $1', [work.id, JSON.stringify(legacy), [88], '青空声优']);
			expect((await detail()).cast).toMatchObject([{ id: 88, name: '若葉', actors: [{ name: '青空声优' }] }]);
			expect((await api('works/search', { query: '青空声优' }, observer)).body.map(x => x.id)).toContain(work.id);
			const sequel = randomUUID();
			const related = async (characterId: number) => (await api('works/show', { workId: work.id, characterId }, observer)).body.relatedWorks;
			await db.query(`INSERT INTO community_work
				(id, tag, category, parent, "categoryName", title, aliases, cover, description, year, total, episodes, characters, featured, visible, "searchText", position, "castIds")
				SELECT $1, 'spring_sequel', category, parent, "categoryName", '续作', aliases, cover, description, year, total, episodes, characters, featured, true, "searchText", position, "castIds"
				FROM community_work WHERE id = $2`, [sequel, work.id]);
			try {
				expect(await related(88)).toMatchObject([{ id: sequel }]);
				expect(await related(89)).toEqual([]);
				await db.query('UPDATE community_work SET visible = false WHERE id = $1', [sequel]);
				expect(await related(88)).toEqual([]);
			} finally {
				await db.query('DELETE FROM community_work WHERE id = $1', [sequel]);
			}
			const initial = await calendar();
			expect(initial).toMatchObject({ episodes: 0, watched: 0, unread: 'plan:' + today + ':3|plan:' + today + ':4' });
			expect((await detail()).episodeGuide).toEqual([{ n: 3, day: today, title: '重逢' }, { n: 4, day: today, title: '重逢' }, { n: 5, day: '', title: '出发' }]);
			expect(initial.schedule[0]).not.toHaveProperty('title');
			expect((await detail()).schedule).toEqual([{ n: 3, day: today }, { n: 4, day: today }]);
			await api('i/registry/set', { scope, key: 'seen:' + work.id, value: initial.receipt }, alice);
			wrongSubject = true;
			await run();
			expect((await detail()).title).toBe('春天');
			expect((await repo.findOneByOrFail({ provider: 'bangumi' })).history[0].failed).toBe(1);
			wrongSubject = false;
			subject.name_cn = '春日';
			dates = ['2036-05-21', ''];
			pause = true;
			await run();
			expect((await search())[0].title).toBe('春天');
			expect((await calendar()).schedule).toEqual(initial.schedule);
			pause = false;
			await run();
			expect(await search()).toMatchObject([{ id: work.id, title: '春日' }]);
			expect(await calendar()).toMatchObject({ unread: '', schedule: [{ n: 3, day: '2036-05-21' }] });
			expect((await detail()).schedule).toHaveLength(1);
			offline = true;
			await run();
			expect((await detail()).schedule).toEqual([{ n: 3, day: '2036-05-21' }]);
			expect((await repo.findOneByOrFail({ provider: 'bangumi' })).history[0].retry).toContainEqual({ source: work.sourceUrl, kind: 'refresh', attempts: 1 });
			const log = (await api('admin/work-sync', {}, rootUser)).body[0].history[0];
			expect(log.scheduleFailed).toBe(1);
			expect(log).not.toHaveProperty('retry');
			offline = false;
			dates = [today, today];
			await run();
			expect((await repo.findOneByOrFail({ provider: 'bangumi' })).history[0].retry).toEqual([]);
			expect((await calendar()).unread).toBe('');
			dates = [];
			await run();
			expect((await detail()).schedule).toEqual([]);
			await save(true);
			expect(await search()).toHaveLength(0);
			await save(false);
			expect(await search()).toHaveLength(1);
			subject.nsfw = true;
			await run();
			await save(false);
			expect(await search()).toHaveLength(0);
		} finally {
			await repo.delete({ provider: 'bangumi' });
		}
	}, 45000);

	test('supplements keyword results with verified trending details and survives a feed outage', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = { id: 'film', parent: '', name: '电影', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false };
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser)).status).toBe(204);
		const repo = db.getRepository(MiWorkSync);
		const movie = { type: 'Movie', title: '春汐候选', cover_image_url: 'https://neodb.social/cover.jpg' };
		const entries = ['A', 'B', 'C', 'D'].map(c => ({ ...movie, uuid: c.repeat(22), title: movie.title + c }));
		let offline = false;
		const service = new WorkSyncService(db, {
			async send(url: string) {
				if (url.includes('/trending/')) {
					if (offline) throw new Error('unavailable');
					return { json: async () => [entries[1], entries[1], entries[2], entries[3]] };
				}
				if (url.includes('/search?')) return { json: async () => ({ data: [entries[0]] }) };
				const detail = entries.find(entry => url.endsWith(entry.uuid))!;
				return { json: async () => ({ ...detail, sensitive: detail === entries[2], year: detail === entries[3] ? null : 2026 }) };
			},
		} as unknown as HttpRequestService, redis);
		try {
			await repo.insert({ provider: 'neodb', enabled: true, hours: 3, keywords: entries[0].title, nextRun: new Date(0), revision: randomUUID() });
			await service.run();
			const search = async () => (await api('works/search', { query: movie.title }, observer)).body.map(w => w.title).sort();
			expect(await search()).toEqual([entries[0].title, entries[1].title]);
			offline = true;
			await repo.update({ provider: 'neodb' }, { cursor: 4, nextRun: new Date(0) });
			await service.run();
			expect((await repo.findOneByOrFail({ provider: 'neodb' })).history[0]).toMatchObject({ added: 0, updated: 2, failed: 0 });
			expect(await search()).toEqual([entries[0].title, entries[1].title]);
		} finally {
			await db.query('DELETE FROM community_work WHERE "sourceUrl" = ANY($1::text[])', [entries.map(entry => 'https://neodb.social/movie/' + entry.uuid)]);
			await repo.delete({ provider: 'neodb' });
		}
	});

	test('catalogue rejects promos, queues equivalent seasons and repairs missing descriptions without changing categories', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const categories = ['anime', 'tv'].map(id => ({ id, parent: '', name: id, icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false }));
		expect((await api('admin/update-meta', { interestRevision, interestCategories: categories }, rootUser)).status).toBe(204);
		const repo = db.getRepository(MiWorkSync);
		const entries = ['春川 第2季', '春川 第二季', '春川 第五个pv', '春川 特别篇', '春川 续集', '春川 空白'].map((title, i) => ({
			type: 'TVSeason', uuid: String(i).repeat(22), title, episode_count: i === 5 ? 0 : 12, year: i === 5 ? 0 : 2026,
			release_date: i === 5 ? '' : '2026-01-02', cover_image_url: i === 5 ? '' : 'https://neodb.social/test.jpg',
			description: i >= 4 ? '' : '原有简介', genre: ['drama'],
		}));
		const urls = entries.map(item => 'https://neodb.social/tv/season/' + item.uuid);
		const service = new WorkSyncService(db, {
			async send(url: string) {
				if (url.includes('/search?')) return { json: async () => ({ data: entries }) };
				if (url.includes('/trending/')) return { json: async () => [] };
				return { json: async () => entries.find(item => url.endsWith(item.uuid)) };
			},
		} as unknown as HttpRequestService, redis);
		const search = async () => (await api('works/search', { query: '春川' }, observer)).body;
		try {
			await repo.insert({ provider: 'neodb', enabled: true, hours: 3, keywords: '春川', nextRun: new Date(0), revision: randomUUID() });
			await service.run();
			expect((await search()).map(work => work.title).sort()).toEqual(['春川 第2季', '春川 特别篇', '春川 续集'].sort());
			expect(await db.query(`SELECT title FROM community_work WHERE "sourceUrl" = ANY($1) AND "matchState" = 'pending'`, [urls])).toEqual([{ title: entries[1].title }]);
			await db.query(`UPDATE community_work SET "syncedAt" = now() - interval '2 days' WHERE "sourceUrl" = ANY($1)`, [urls]);
			await db.query(`UPDATE community_work SET "syncedAt" = now() - interval '3 days' WHERE "sourceUrl" = $1`, [urls[0]]);
			entries[0].genre = ['Animation'];
			entries[4].description = '补齐的简介';
			await repo.update({ provider: 'neodb' }, { nextRun: new Date(0) });
			await service.run();
			expect(await search()).toEqual(expect.arrayContaining([
				expect.objectContaining({ title: entries[0].title, category: 'tv' }),
				expect.objectContaining({ title: entries[4].title, description: entries[4].description }),
			]));
		} finally {
			await db.query('DELETE FROM community_work WHERE "sourceUrl" = ANY($1::text[])', [urls]);
			await repo.delete({ provider: 'neodb' });
		}
	});

	test('catalogue retries preserve keyword and ranking checks across rotation and stop after three retries', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = { id: 'game', parent: '', name: '游戏', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false };
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser)).status).toBe(204);
		const repo = db.getRepository(MiWorkSync);
		const game = { type: 'Game', title: '潮汐试炼', cover_image_url: 'https://neodb.social/game.jpg' };
		const entries = ['X', 'Y', 'Z'].map(c => ({ ...game, uuid: c.repeat(22), title: game.title + c }));
		let first = true;
		let outages = 0;
		const service = new WorkSyncService(db, {
			async send(url: string) {
				if (url.includes('/search?')) return { json: async () => ({ data: first ? [entries[0]] : [] }) };
				if (url.includes('/trending/')) return { json: async () => first ? entries.slice(1) : [] };
				// Editorial suggestions share this feed. Skip incomplete metadata without consuming a retry slot.
				if (editorialGames.has(url.replace('/api/', '/'))) return { json: async () => ({ uuid: url.split('/').pop(), type: 'Game' }) };
				const entry = entries.find(item => url.endsWith(item.uuid))!;
				if (entry === entries[2]) outages++;
				if (first || entry === entries[2]) throw new Error('unavailable');
				return { json: async () => ({ ...entry, year: entry === entries[1] ? null : 2026 }) };
			},
		} as unknown as HttpRequestService, redis);
		try {
			await repo.insert({ provider: 'neodb', enabled: true, cursor: 1, hours: 3, keywords: '其他,潮汐', nextRun: new Date(0), revision: randomUUID() });
			const run = async () => {
				await repo.update({ provider: 'neodb' }, { nextRun: new Date(0) });
				await service.run();
				return repo.findOneByOrFail({ provider: 'neodb' });
			};
			const failed = await run();
			expect(failed.history[0]).toMatchObject({ failed: 3, added: 0 });
			expect(failed.history[0].retry).toHaveLength(3);
			expect(failed.nextRun.getTime() - Date.now()).toBeGreaterThan(290000);
			first = false;
			expect(failed.cursor).toBe(2);
			const partial = await run();
			expect(partial.history[0]).toMatchObject({ added: 1, skipped: 1, failed: 0 });
			expect(partial.nextRun.getTime() - Date.now()).toBeLessThanOrEqual(300000);
			expect((await api('works/search', { query: game.title }, observer)).body.map(w => w.title)).toEqual([entries[0].title]);
			for (let i = 1; i <= 3; i++) {
				const retry = await run();
				expect(retry.failures).toBe(i);
				expect(retry.nextRun.getTime() - Date.now()).toBeGreaterThan(300000 * 2 ** (i - 1) - 10000);
			}
			const recovered = await run();
			expect(outages).toBe(4);
			expect(recovered.history[0].retry).toEqual([]);
			expect(recovered.failures).toBe(0);
		} finally {
			await db.query('DELETE FROM community_work WHERE "sourceUrl" = ANY($1::text[])', [entries.map(entry => 'https://neodb.social/game/' + entry.uuid)]);
			await repo.delete({ provider: 'neodb' });
		}
	});

	test('discovers verified seasons during a search outage and rejects a mismatched series', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = { id: 'tv', parent: '', name: '剧集', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false };
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category, { ...category, id: 'anime', name: '动画' }] }, rootUser)).status).toBe(204);
		const repo = db.getRepository(MiWorkSync);
		const show = { type: 'TVShow', uuid: 'S'.repeat(22) };
		const seasons = ['K', 'L', 'M'].map(c => c.repeat(22));
		let first = true;
		const service = new WorkSyncService(db, {
			async send(url: string) {
				if (url.includes('/search?')) throw new Error('unavailable');
				if (url.includes('/trending/')) return { json: async () => [show] };
				if (url.endsWith(show.uuid)) return { json: async () => ({ ...show, genre: ['animation'], season_uuids: seasons }) };
				const uuid = seasons.find(id => url.endsWith(id));
				if (first && uuid === seasons[2]) throw new Error('timeout');
				return { json: async () => ({
					type: 'TVSeason', uuid, parent_uuid: uuid === seasons[0] ? show.uuid : 'wrong',
					year: 2026, cover_image_url: 'https://neodb.social/cover.jpg', title: '海风剧集' + uuid?.[0],
				}) };
			},
		} as unknown as HttpRequestService, redis);
		try {
			await repo.insert({ provider: 'neodb', cursor: 2, enabled: true, hours: 2, keywords: '海风', nextRun: new Date(0), revision: randomUUID() });
			await service.run();
			expect((await api('works/search', { query: '海风剧集', category: 'anime' }, observer)).body.map(w => w.title)).toEqual(['海风剧集K']);
			const row = await repo.findOneByOrFail({ provider: 'neodb' });
			expect(row.cursor).toBe(3);
			expect(row.history[0]).toMatchObject({ added: 1, failed: 2, skipped: 1 });
			expect(row.history[0].retry).toMatchObject([{ kind: 'ranking', parent: show.uuid }]);
			first = false;
			await repo.update({ provider: 'neodb' }, { nextRun: new Date(0) });
			await service.run();
			expect((await repo.findOneByOrFail({ provider: 'neodb' })).history[0]).toMatchObject({ added: 0, skipped: 1, retry: [] });
			expect((await api('works/search', { query: '海风剧集', category: 'anime' }, observer)).body.map(w => w.title)).toEqual(['海风剧集K']);
		} finally {
			await db.query('DELETE FROM community_work WHERE "sourceUrl" = ANY($1::text[])', [seasons.map(id => 'https://neodb.social/tv/season/' + id)]);
			await repo.delete({ provider: 'neodb' });
		}
	});

	test('ranking shrinks small samples, ignores baselines and respects Shanghai calendar periods', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = {
			id: 'film', parent: '', name: '电影', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
			works: ['榜单甲', '榜单乙', '榜单丙', '榜单丁'].map(tag => ({ tag, characters: [], episodes: 0, description: '' })),
		};
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser)).status).toBe(204);
		const works = (await api('works/search', { category: 'film' }, observer)).body;
		const voters = [alice, bob, rootUser, await signup({ username: 'rankfour' }), await signup({ username: 'rankfive' })];
		const rate = (index: number, user: number, score: number, version: string | null = null) =>
			api('works/rate', { workId: works[index].id, status: 'none', review: '', spoiler: false, version, score }, voters[user]);
		const ranking = async (board: 'month' | 'year' | 'top' | 'hot', periodOffset = 0) =>
			(await api('works/ranking', { board, category: 'film', periodOffset }, observer)).body;
		for (const i of [0, 1, 2, 3, 4]) {
			if (i < 3) expect((await rate(0, i, 10)).status).toBe(200);
			expect((await rate(1, i, i < 2 ? 10 : 9)).status).toBe(200);
			expect((await rate(2, i, 1)).status).toBe(200);
		}
		const solo = (await rate(3, 0, 10)).body;
		expect((await ranking('top')).items.map(item => item.work.average)).toEqual([9.4, 10, 1]);
		expect((await ranking('hot')).items).toHaveLength(4);
		expect((await ranking('month')).items).toHaveLength(3);
		expect((await ranking('year')).items).toHaveLength(3);
		expect((await ranking('month', 1)).items).toHaveLength(0);
		expect((await api('works/ranking', { board: 'top', category: 'anime' }, observer)).body.items).toHaveLength(0);
		const token = await createAppToken(alice, ['read:account']);
		await db.query('INSERT INTO work_award_vote (year, category, "userId", "workId") VALUES ($1, $2, $3, $4)', [new Date(Date.now() + 28800000).getUTCFullYear(), 'film', alice.id, works[0].id]);
		expect((await api('works/awards', {}, alice)).body.ballots).toHaveLength(1);
		const external = (await api('works/awards', {}, { token })).body;
		expect(external.ballots).toEqual([]);
		expect(external.items.some(row => row.mine)).toBe(false);
		const top = await ranking('top');
		expect(top.items[0].weighted!).toBeGreaterThan(top.items[1].weighted!);
		expect((await ranking('hot')).items[0].weighted).toBeNull();
		const voter = await db.manager.findOneByOrFail(MiUser, { id: alice.id }) as MiLocalUser;
		const ballot = new AwardVote(db);
		const awards = new Awards(db);
		const year = 2032;
		const cast = (workId: string | null, category = 'film', previous: string | null = null) => ballot.exec({ workId, year, category, previous }, voter, null);
		const report = async (member: MiLocalUser | null = voter) => await awards.exec({ year }, member, null) as Misskey.entities.WorksAwardsResponse;
		const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2032-12-10T15:59:59Z'));
		try {
			await db.query('UPDATE work_score_event SET "createdAt" = $1 WHERE "workId" = ANY($2::uuid[])', ['2026-06-01', works.map(work => work.id)]);
			clock.mockReturnValue(Date.parse('2026-12-15T00:00:00Z'));
			await expect(ballot.exec({ year: 2026, category: 'film', workId: works[0].id, previous: null }, voter, null)).rejects.toMatchObject({ code: 'INVALID_AWARD_VOTE' });
			clock.mockReturnValue(Date.parse('2026-12-31T00:00:00Z'));
			expect((await awards.exec({}, voter, null)).items).toEqual([]);
			await db.query('UPDATE work_score_event SET "createdAt" = $1 WHERE "workId" = ANY($2::uuid[])', ['2032-06-01', works.map(work => work.id)]);
			clock.mockReturnValue(Date.parse('2032-12-10T15:59:59Z'));
			expect((await report()).phase).toBe('nomination');
			await expect(cast(works[0].id)).rejects.toMatchObject({ code: 'INVALID_AWARD_VOTE' });
			clock.mockReturnValue(Date.parse('2032-12-10T16:00:00Z'));
			expect((await report()).phase).toBe('vote');
			await expect(cast(works[3].id)).rejects.toMatchObject({ code: 'INVALID_AWARD_VOTE' });
			await expect(cast(works[0].id, 'anime')).rejects.toMatchObject({ code: 'INVALID_AWARD_VOTE' });
			await db.query('INSERT INTO work_award_vote (year, category, "userId", "workId") VALUES ($1, $2, $3, $4)', [year, 'screen', voter.id, works[0].id]);
			expect((await report()).ballots).toEqual([{ category: 'film', workId: works[0].id }]);
			await cast(null, 'film', works[0].id);
			await Promise.all([cast(works[0].id), cast(works[0].id)]);
			await cast(works[1].id, 'film', works[0].id);
			await expect(cast(null, 'film', works[0].id)).rejects.toMatchObject({ code: 'INVALID_AWARD_VOTE' });
			expect((await report(null)).ballots).toEqual([]);
			expect((await report()).ballots).toEqual([{ category: 'film', workId: works[1].id }]);
			expect((await report()).items.filter(row => row.mine)).toMatchObject([{ work: { id: works[1].id }, votes: null }]);
			expect((await report(null)).items.every(row => !row.mine && row.votes === null)).toBe(true);
			await cast(null, 'film', works[1].id);
			expect((await report()).items.some(row => row.mine)).toBe(false);
			await cast(works[0].id);
			await db.query('INSERT INTO work_award_vote (year, category, "userId", "workId") VALUES ($1, $2, $3, $4)', [year, 'old', alice.id, works[0].id]);
			clock.mockReturnValue(Date.parse('2032-12-24T16:00:00Z'));
			expect((await report()).phase).toBe('count');
			await expect(cast(null)).rejects.toMatchObject({ code: 'INVALID_AWARD_VOTE' });
			clock.mockReturnValue(Date.parse('2032-12-30T16:00:00Z'));
			expect((await report(null)).items.find(row => row.work.id === works[0].id)).toMatchObject({ votes: 1, mine: false });
		} finally {
			clock.mockRestore();
			await db.query('UPDATE work_score_event SET "createdAt" = now() WHERE "workId" = ANY($1::uuid[])', [works.map(work => work.id)]);
		}
		const change = (await rate(3, 0, 9, solo.version)).body;
		await rate(3, 1, 8);
		await rate(3, 2, 7);
		expect((await ranking('month')).items.find(row => row.work.id === works[3].id)?.work).toMatchObject({ average: 8, count: 3 });
		await rate(3, 0, 0, change.version);
		expect((await ranking('month')).items).toHaveLength(3);
		await db.query('UPDATE work_score_event SET baseline = true WHERE "workId" = $1', [works[0].id]);
		expect((await ranking('month')).items).toHaveLength(2);
		expect((await ranking('top')).items).toHaveLength(3);
		await db.query(`UPDATE work_score_event SET "createdAt" =
			(date_trunc('month', now() AT TIME ZONE 'Asia/Shanghai') AT TIME ZONE 'Asia/Shanghai') - interval '1 second'
			WHERE "workId" = $1`, [works[1].id]);
		expect((await ranking('month', 1)).items).toMatchObject([{ work: { id: works[1].id, count: 5 } }]);
		expect((await ranking('month')).items).toHaveLength(1);
	});

	test('subtitle grants, draft isolation, immutable editions and revocation', async () => {
		const author = await signup({ username: 'subteam' });
		const other = await signup({ username: 'subindividual' });
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = {
			id: 'anime', parent: '', name: '动漫', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
			works: ['字幕测试第一季', '字幕测试第二季'].map(tag => ({ tag, characters: [], total: 12, episodes: 0, description: '' })),
		};
		await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser);
		const [a, b] = (await api('works/search', { query: '字幕测试' }, observer)).body;
		const data = { workId: a.id, language: '中文', format: 'ASS', source: 'WEB', state: 'public', episode: 2, confirmed: true, url: 'https://example.org/2' } as const;
		expect((await api('works/save-subtitle', data, author)).status).toBe(400);
		for (const member of [author, other]) {
			expect((await api('admin/update-verification', {
				userId: member.id, kind: member === author ? 'organization' : 'personal', description: '字幕', canPublishSubtitles: true, revision: null,
			}, rootUser)).status).toBe(204);
		}
		expect((await api('works/save-subtitle', { ...data, episode: 13 }, author)).status).toBe(400);
		expect((await api('works/save-subtitle', { ...data, confirmed: false }, author)).status).toBe(400);
		const { id } = (await api('works/save-subtitle', { ...data, state: 'draft', episode: 1, url: '' }, author)).body;
		expect(id).toBeTruthy();
		const read = async () => (await api('works/subtitles', { id }, observer)).body;
		expect(await read()).toEqual([]);
		const [draft] = (await api('works/subtitles', { id, mine: true }, author)).body;
		const edit = { ...data, id, revision: draft.revision };
		expect((await api('works/save-subtitle', edit, other)).status).toBe(400);
		expect((await api('works/save-subtitle', { ...edit, workId: b.id }, author)).status).toBe(400);
		expect((await api('works/save-subtitle', { ...edit, url: 'javascript:alert(1)' }, author)).status).toBe(400);
		expect((await api('works/save-subtitle', edit, author)).status).toBe(200);
		expect((await read())[0].entries).toMatchObject([{ episode: 2 }]);
		expect((await api('works/save-subtitle', data, author)).status).toBe(400);
		expect((await api('works/save-subtitle', edit, author)).status).toBe(400);
		const update = { ...edit, revision: (await read())[0].revision, episode: 3 };
		expect((await api('works/save-subtitle', { ...update, format: 'SRT' }, author)).status).toBe(400);
		expect((await api('works/save-subtitle', update, author)).status).toBe(200);
		expect((await read())[0].entries).toMatchObject([{ episode: 3 }, { episode: 2 }]);
		expect((await api('works/subtitles', { workId: b.id }, observer)).body).toEqual([]);
		const second = await api('works/save-subtitle', { ...data, workId: b.id }, author);
		expect(second.status).toBe(200);
		expect(second.body.id).not.toBe(id);
		expect((await api('works/save-subtitle', data, other)).status).toBe(200);
		expect((await api('works/subtitles', { workId: a.id }, observer)).body).toHaveLength(2);
		const hide = { workId: a.id, id, revision: (await read())[0].revision, state: 'hidden' } as const;
		expect((await api('works/save-subtitle', hide, author)).status).toBe(200);
		expect(await read()).toEqual([]);
		const [hidden] = (await api('works/subtitles', { id, mine: true }, author)).body;
		expect((await api('works/save-subtitle', { ...update, revision: hidden.revision }, author)).status).toBe(200);
		expect((await read())[0].entries).toHaveLength(2);
		expect((await api('blocking/create', { userId: author.id }, observer)).status).toBe(200);
		expect(await read()).toEqual([]);
		await api('blocking/delete', { userId: author.id }, observer);
		expect(await read()).toHaveLength(1);
		const revision = (await api('users/show', { userId: author.id }, rootUser)).body.verificationRevision ?? null;
		expect((await api('admin/update-verification', { userId: author.id, kind: 'revoke', description: '', revision }, rootUser)).status).toBe(204);
		expect(await read()).toEqual([]);
		expect((await api('works/save-subtitle', { ...data, workId: b.id }, author)).status).toBe(400);
	});

	test('score signals require review, exclusion is reversible and never resurrects a prior vote', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = {
			id: 'film', parent: '', name: '电影', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
			works: [{ tag: '酷评复核测试', characters: [], episodes: 0, description: '' }],
		};
		await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser);
		const workId = (await api('works/search', { query: '酷评复核测试' }, observer)).body[0].id;
		const voters = [alice, bob, rootUser, await signup({ username: 'reviewfour' }), await signup({ username: 'reviewfive' })];
		const vote = { workId, status: 'none', review: '', spoiler: false, version: null, score: 10 } as const;
		const old = (await api('works/rate', { ...vote, score: 8 }, alice)).body;
		const edit = { ...vote, version: old.version, review: '喜欢原声带' };
		const latest = (await api('works/rate', edit, alice)).body;
		for (const voter of voters.slice(1)) await api('works/rate', vote, voter);
		// Avoid crossing a ten-minute boundary while the test runs.
		await db.query('UPDATE work_score_event SET "createdAt" = now() WHERE "workId" = $1 AND score = 10', [workId]);
		const query = { query: '酷评复核测试' };
		expect((await api('admin/work-scores', query, bob)).status).toBe(403);
		const token = await createAppToken(rootUser, ['read:admin:meta']);
		expect((await api('admin/work-scores', query, { token })).status).not.toBe(200);
		const pending = (await api('admin/work-scores', query, rootUser)).body;
		expect(pending).toHaveLength(5);
		expect(pending[0].voters).toBe(5);
		expect(pending[0]).not.toHaveProperty('userId');
		expect(pending[0].current).toBe(true);
		const action = { eventId: latest.version!, expected: 0, excluded: true, reason: '人工核实重复投票' };
		expect((await api('admin/review-work-score', action, bob)).status).toBe(403);
		expect((await api('admin/review-work-score', { ...action, reason: ' ' }, rootUser)).status).toBe(400);
		const own = pending.find(row => row.username === rootUser.username)!;
		expect((await api('admin/review-work-score', { ...action, eventId: own.eventId }, rootUser)).status).toBe(400);
		const ratings = async () => (await api('works/ratings', { workId }, observer)).body;
		expect((await ratings()).count).toBe(5);
		const decisions = await Promise.all([0, 1].map(() => api('admin/review-work-score', action, rootUser)));
		expect(decisions.map(r => r.status).sort()).toEqual([204, 400]);
		expect(await ratings()).toMatchObject({ count: 4, average: 10, distribution: [0, 0, 0, 0, 4], reviews: [{ score: 0, review: edit.review }] });
		expect((await api('works/show', { workId }, observer)).body.count).toBe(4);
		expect((await api('works/library', { workId }, alice)).body.items[0].score).toBe(10);
		for (const board of ['top', 'month', 'year'] as const) {
			const ranks = (await api('works/ranking', { board }, observer)).body.items;
			expect(ranks.find(r => r.work.id === workId)?.work).toMatchObject({ count: 4, average: 10 });
		}
		const rows = async () => (await api('admin/work-scores', { ...query, state: 'all' }, rootUser)).body;
		const excluded = (await rows()).find(row => row.eventId === action.eventId)!;
		expect(excluded.history).toMatchObject([{ excluded: true, reason: action.reason }]);
		const update = (await api('works/rate', { ...edit, version: latest.version, status: 'want' }, alice)).body;
		expect((await ratings()).count).toBe(4);
		const restore = { ...action, excluded: false, expected: excluded.decision, reason: '复查后恢复' };
		expect((await api('admin/review-work-score', restore, rootUser)).status).toBe(204);
		expect((await ratings()).count).toBe(5);
		const accepted = (await rows()).find(row => row.eventId === action.eventId)!;
		expect(accepted.history).toHaveLength(2);
		await api('admin/review-work-score', { ...action, expected: accepted.decision }, rootUser);
		await api('works/rate', { ...edit, version: update.version, score: 7 }, alice);
		expect(await ratings()).toMatchObject({ count: 5, average: 9.4 });
		await api('works/rate', { ...vote, score: 0, version: (await api('works/library', { workId }, alice)).body.items[0].version }, alice);
		const other = (await api('works/library', { workId }, bob)).body.items[0];
		await api('works/rate', { ...vote, score: 0, version: other.version }, bob);
	});

	test('private journal filters, atomic edits and profile opt-in preserve scores and reviews', async () => {
		const reader = await signup({ username: 'journalreader' });
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = (id: string, tag: string) => ({
			id, parent: '', name: tag, icon: 'movie', cover: '', topics: [tag], keywords: [], hidden: false, featured: false, home: false,
			works: [{ tag, aliases: 'Blue' + id, characters: [], episodes: 4, description: '' }],
		});
		const interestCategories = [category('anime', '晴空物语'), category('game', '时空旅程')];
		expect((await api('admin/update-meta', { interestRevision, interestCategories }, rootUser)).status).toBe(204);
		const add = async (query: string, score: number) => {
			const workId = (await api('works/search', { query }, observer)).body[0].id;
			const rating = await api('works/rate', { workId, score, review: '公开短评', version: null, spoiler: false, status: 'doing' }, reader);
			return { workId, version: rating.body.version!, status: 'paused' as const };
		};
		const one = await add('晴空物语', 9);
		const two = await add('时空旅程', 6);
		const get = async (query: Misskey.entities.WorksLibraryRequest = {}) => (await api('works/library', query, reader)).body;
		const change = async (items: Misskey.entities.WorksUpdateLibraryRequest['items']) => (await api('works/update-library', { items }, reader)).status;
		expect((await get()).items[0].startedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		expect((await api('works/update-library', { items: [one] }, alice)).status).toBe(400);
		expect((await api('works/update-library', { items: [one] })).status).not.toBe(204);
		expect(await change([one, one])).toBe(400);
		expect(await change([{ ...one, startedOn: '2025-02-29' }])).toBe(400);
		expect(await change([{ ...one, finishedOn: '2999-01-01' }])).toBe(400);
		expect(await change([{ ...one, startedOn: '2025-03-02', finishedOn: '2025-03-01' }])).toBe(400);
		expect(await change([one, { ...two, version: randomUUID() }])).toBe(400);
		expect((await get()).doing).toBe(2);
		expect(await change([one, { ...two, status: 'dropped' }])).toBe(204);
		expect((await get({ sort: 'score' })).items[0].score).toBe(9);
		expect(await get({ category: 'game', filter: 'dropped' })).toMatchObject({ paused: 1, dropped: 1, items: [{ score: 6 }] });
		expect((await get({ query: 'BlueAnime', filter: 'paused' })).items).toHaveLength(1);
		expect(await change([one])).toBe(400);
		const edit = { ...one, version: (await get({ workId: one.workId })).items[0].version, status: 'done' as const,
			startedOn: '2024-02-29', finishedOn: '2024-03-05', memo: '私人感想', showcase: true };
		expect(await change([edit])).toBe(204);
		const journal = await get({ query: '私人', sort: 'finished', filter: 'showcase' });
		expect(journal.items).toHaveLength(1);
		expect(journal.items[0]).toMatchObject({ status: 'done', startedOn: edit.startedOn, finishedOn: edit.finishedOn, memo: edit.memo });
		const profile = (await api('works/showcase', { userId: reader.id }, alice)).body;
		expect(profile).toMatchObject([{ review: '公开短评', score: 9 }]);
		expect(profile[0]).not.toHaveProperty('memo');
		expect(profile[0]).not.toHaveProperty('finishedOn');
		const reviews = (await api('works/ratings', { workId: one.workId }, alice)).body.reviews;
		expect(reviews[0]).not.toHaveProperty('memo');
		expect((await api('works/score-history', { workId: one.workId }, reader)).body).toHaveLength(1);
		await api('works/rate', { workId: one.workId, score: 8, review: '', version: journal.items[0].version, spoiler: false, status: 'done' }, reader);
		const rated = (await get({ workId: one.workId })).items[0];
		expect(rated).toMatchObject({ score: 8, memo: edit.memo, finishedOn: edit.finishedOn, showcase: false });
		await api('works/rate', { workId: one.workId, score: 0, review: '', version: rated.version, spoiler: false, status: 'none' }, reader);
		const note = (await get({ workId: one.workId })).items[0];
		expect(note.memo).toBe(edit.memo);
		expect(await change([{ ...one, version: note.version, status: 'none', memo: '' }])).toBe(204);
		expect((await get({ workId: one.workId })).items).toHaveLength(0);
	});

	test('catalogue keeps scores, threads, essays and watch progress separate across seasons and split parts', async () => {
		const viewer = await signup();
		const peer = await signup();
		const tags = ['星舟第一季', '星舟第二季', '星舟第三季', '星舟第三季下篇'];
		const works = tags.map(tag => ({ tag, characters: [], episodes: 10, description: '' }));
		const category = { id: 'anime', parent: '', name: '动画', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false, works };
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser)).status).toBe(204);
		const list = (await api('works/search', { query: '星舟' }, observer)).body;
		const ids = tags.map(tag => list.find(w => w.tag === tag)!.id);
		expect(new Set(ids).size).toBe(4);
		const watch = (key: string, watched: number) => api('i/registry/set', { scope: ['client', 'community', 'watchlist'], key, value: { watched } }, viewer);
		const ratings = async (workId: string) => (await api('works/ratings', { workId }, peer)).body;
		const entry = { status: 'doing', spoiler: false, version: null } as const;
		for (const [i, workId] of ids.entries()) {
			const tag = tags[i];
			expect((await api('works/rate', { ...entry, workId, score: i + 6, review: tag }, viewer)).status).toBe(200);
			await watch(tag, i + 1);
			await post(viewer, { text: '独立长评 ' + i + '\n#酷评长评 #' + tag });
		}
		const [first, second] = ids;
		const reviewId = (await ratings(first)).reviews[0].reviewId;
		const reply = { reviewId, action: 'reply', replyId: randomUUID(), body: '第一季的回复' } as const;
		expect((await api('works/interact', { ...reply, workId: second }, peer)).status).toBe(400);
		expect((await api('works/interact', { ...reply, workId: first }, peer)).status).toBe(204);
		expect((await api('works/replies', { workId: first, reviewId }, viewer)).body).toHaveLength(1);
		const version = (await api('works/library', { workId: first }, viewer)).body.items[0].version;
		const edit = await api('works/rate', { ...entry, version, workId: first, score: 10, review: '重看第一季' }, viewer);
		expect((await ratings(first)).average).toBe(10);
		expect((await api('works/rate', { ...entry, version: edit.body.version, workId: first, score: 0, review: '' }, viewer)).status).toBe(200);
		await watch(tags[0], 9);
		expect((await ratings(first)).count).toBe(0);
		const calendar = (await api('works/calendar', {}, viewer)).body.items;
		expect((await api('works/calendar', {}, peer)).body.items).toHaveLength(0);
		for (const [i, workId] of ids.entries()) {
			expect(calendar.find(row => row.id === workId)?.watched).toBe(i === 0 ? 9 : i + 1);
			if (i) expect(await ratings(workId)).toMatchObject({ average: i + 6, count: 1, reviews: [{ review: tags[i] }] });
			const essays = await api('notes/search-by-tag', { query: [['酷评长评', tags[i]]], publicOnly: true, reply: false, renote: false }, peer);
			expect(essays.body.map(note => note.text)).toEqual(['独立长评 ' + i + '\n#酷评长评 #' + tags[i]]);
		}
	});

	test('calendar separates schedules, confirmed episodes, private bells and read receipts', async () => {
		const user = await signup({ username: 'calendarreader' });
		const load = async () => (await api('works/calendar', {}, user)).body;
		const { today } = await load();
		const publish = async (episodes: number, nextEpisodeDate: string, hidden = false) => {
			const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
			const works = [{ tag: '更新测试', characters: [], episodes, description: '', nextEpisodeDate, releaseDate: today }];
			const row = { id: 'anime', parent: '', name: '动画', icon: 'movie', cover: '', topics: ['动画'], keywords: [], hidden, featured: false, home: false, works };
			return (await api('admin/update-meta', { interestRevision, interestCategories: [row] }, rootUser)).status;
		};
		expect(await publish(2, '2025-02-29')).toBe(400);
		expect(await publish(2, today)).toBe(204);
		expect((await api('works/calendar', {})).status).not.toBe(200);
		expect((await load()).items).toHaveLength(0);
		const scope = ['client', 'community', 'work_calendar'];
		const track = async (watched: number) => api('i/registry/set', { scope: ['client', 'community', 'watchlist'], key: '更新测试', value: { watched } }, user);
		await track(2);
		const [row] = (await load()).items;
		expect(row).toMatchObject({ watched: 2, episodes: 2, enabled: true, episodeDay: '', unread: 'release:' + today + '|plan:' + today + ':3' });
		expect((await api('works/calendar', {}, rootUser)).body.items).toHaveLength(0);
		const set = async (key: string, value: unknown) => api('i/registry/set', { scope, key, value }, user);
		await set('seen:' + row.id, row.receipt);
		expect((await load()).items[0].unread).toBe('');
		expect(await publish(3, today)).toBe(204);
		const [updated] = (await load()).items;
		expect(updated.unread).toBe('episode:' + today + ':3');
		await set('*', { [row.id]: updated.receipt });
		expect((await load()).items[0].unread).toBe('');
		await set(row.id, false);
		expect(await publish(4, '')).toBe(204);
		expect((await load()).items[0]).toMatchObject({ enabled: false, unread: '' });
		await set(row.id, true);
		expect((await load()).items[0].unread).toContain(':4');
		await track(4);
		expect((await load()).items[0].unread).toBe('');
		expect(await publish(4, '', true)).toBe(204);
		expect((await load()).items).toHaveLength(0);
	});

	test('recommendations support cold start, private feedback and visible social signals', async () => {
		const viewer = await signup({ username: 'picksreader' });
		const peer = await signup({ username: 'pickswriter' });
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = (id: string, name: string, tags: string[]) => ({
			id, parent: '', name, icon: 'movie', cover: '', topics: [name], keywords: [], hidden: false, featured: false, home: false,
			works: tags.map(tag => ({ tag, characters: [], episodes: 0, description: '' })),
		});
		const interestCategories = [category('film', '电影', ['秋日序曲', '秋日终章', '秋日外传']), category('anime', '动画', ['群星之夜', '星河长明'])];
		expect((await api('admin/update-meta', { interestCategories, interestRevision }, rootUser)).status).toBe(204);
		const get = async (user = viewer) => (await api('works/recommendations', {}, user)).body;
		const set = (action: Misskey.entities.WorksPreferenceRequest) => api('works/preference', action, viewer);
		const token = await createAppToken(viewer, ['read:account', 'write:account']);
		for (const user of [undefined, { token }]) {
			expect((await api('works/recommendations', {}, user)).status).not.toBe(200);
			expect((await api('works/preference', { action: 'less', category: 'film' }, user)).status).not.toBe(204);
		}
		const cold = await get();
		expect(cold.cold).toBe(true);
		expect(cold.items).toHaveLength(5);
		const [first, second, third] = cold.items.filter(item => item.category === 'film');
		const [pick, other] = cold.items.filter(item => item.category === 'anime');
		expect((await set({ action: 'less', category: 'unknown' })).status).toBe(400);
		expect((await set({ action: 'prefer', category: 'film' })).status).toBe(204);
		expect((await get()).items[0]).toMatchObject({ category: 'film', reason: 'interest' });
		await Promise.all([first, second, first].map(item => set({ action: 'hide', workId: item.id })));
		expect((await get()).items).toHaveLength(3);
		const hidden = (await get()).hidden;
		expect(hidden).toHaveLength(2);
		expect((await api('works/recommendations', { hiddenOffset: 1 }, viewer)).body).toMatchObject({ hidden: hidden.slice(1), hiddenMore: false });
		expect((await get(peer)).items).toHaveLength(5);
		expect((await api('works/show', { workId: first.id }, observer)).status).toBe(200);
		for (const item of [first, second]) await set({ action: 'restore', workId: item.id });
		await set({ action: 'less', category: 'film' });
		expect((await get()).items[0].category).toBe('anime');
		await set({ action: 'normal', category: 'film' });
		const scope = ['client', 'community', 'topics'];
		await api('i/registry/set', { key: 'tag:动画', value: '动画', scope }, viewer);
		expect((await get()).items[0]).toMatchObject({ category: 'anime', reason: 'interest' });
		await api('i/registry/remove', { key: 'tag:动画', scope }, viewer);
		const vote = { version: null, score: 9, review: '剧透不可展示', spoiler: true, status: 'none' } as const;
		await api('works/rate', { ...vote, workId: first.id }, viewer);
		await api('works/rate', { ...vote, workId: second.id, status: 'want', score: 0, review: '' }, viewer);
		const similar = await get();
		expect(similar.items).toHaveLength(3);
		expect(similar.items.find(row => row.id === third.id)).toMatchObject({ reason: 'similar', because: first.title });
		await api('works/rate', { ...vote, workId: first.id }, peer);
		const high = (await api('works/rate', { ...vote, workId: pick.id }, peer)).body;
		await api('works/rate', { ...vote, workId: other.id, review: '' }, peer);
		const reason = async () => (await get()).items.find(row => row.id === pick.id)?.reason;
		expect(await reason()).toBe('peer');
		await api('following/create', { userId: peer.id }, viewer);
		expect(await reason()).toBe('following');
		const personal = await get();
		expect(JSON.stringify(personal)).not.toContain(vote.review);
		expect(personal.items.find(row => row.id === other.id)?.reason).toBe('discover');
		await api('mute/create', { userId: peer.id }, viewer);
		expect(await reason()).toBe('discover');
		await api('mute/delete', { userId: peer.id }, viewer);
		await api('admin/review-work-score', { eventId: high.version!, expected: 0, excluded: true, reason: '复核异常评分' }, rootUser);
		expect(await reason()).toBe('discover');
		expect((await get()).items.find(row => row.id === pick.id)?.count).toBe(0);
	});

	test('peers and followed reviews respect anonymity, discovery settings, moderation and relationship boundaries', async () => {
		const viewer = await signup({ username: 'peerreader' });
		const peer = await signup({ username: 'peerwriter' });
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = {
			id: 'film', parent: '', name: '电影', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
			works: ['同好甲', '同好乙', '同好丙', '同好丁'].map(tag => ({ tag, characters: [], episodes: 0, description: '' })),
		};
		await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser);
		const works = (await api('works/search', { query: '同好' }, observer)).body;
		const rate = async (index: number, user: typeof viewer, score: number, review = '', version: string | null = null) =>
			(await api('works/rate', { workId: works[index].id, score, review, version, status: 'want', spoiler: true }, user)).body;
		const peers = async () => (await api('works/peers', {}, viewer)).body;
		const filter = { workId: works[0].id, sort: 'following' } as const;
		const friends = async () => (await api('works/ratings', filter, viewer)).body;
		const token = await createAppToken(viewer, ['read:account']);
		expect((await api('works/peers', {})).status).not.toBe(200);
		expect((await api('works/peers', {}, { token })).status).not.toBe(200);
		await rate(0, viewer, 9, '开场太棒了');
		const anonymous = await rate(0, peer, 10);
		await rate(1, peer, 10, '不要泄露剧透');
		await rate(2, peer, 10);
		await rate(3, peer, 9, '已在兴趣库');
		await rate(3, viewer, 0);
		expect(await peers()).toEqual([]);
		const shared = await rate(0, peer, 10, '结局很意外', anonymous.version);
		expect((await api('works/interact', { workId: filter.workId, reviewId: shared.reviewId!, action: 'like' }, viewer)).status).toBe(204);
		const liked = async (user: { token: string }) => (await api('works/ratings', { workId: filter.workId }, user)).body.reviews.find(item => item.user.id === peer.id)?.liked;
		expect(await liked(viewer)).toBe(true);
		expect(await liked({ token })).toBe(false);
		const matches = await peers();
		expect(matches).toMatchObject([{ user: { id: peer.id }, count: 1, common: [{ id: works[0].id }], picks: [{ id: works[1].id }] }]);
		expect(JSON.stringify(matches)).not.toContain('不要泄露剧透');
		expect(matches[0].common[0]).not.toHaveProperty('status');
		await api('i/update', { isExplorable: false }, peer);
		expect(await peers()).toEqual([]);
		await api('i/update', { isExplorable: true }, peer);
		const decision = { eventId: anonymous.version!, expected: 0, excluded: true, reason: '复核' };
		expect((await api('admin/review-work-score', decision, rootUser)).status).toBe(204);
		expect(await peers()).toEqual([]);
		const [row] = (await api('admin/work-scores', { query: peer.username, state: 'excluded' }, rootUser)).body;
		await api('admin/review-work-score', { ...decision, expected: row.decision, excluded: false }, rootUser);
		expect(await peers()).toHaveLength(1);
		await api('following/create', { userId: peer.id }, viewer);
		expect(await peers()).toEqual([]);
		expect(await friends()).toMatchObject({ count: 2, average: 9.5, followingVotes: 1, followingReviews: 1, followingAverage: 10, reviews: [{ user: { id: peer.id }, spoiler: true }] });
		expect((await api('works/ratings', filter)).status).toBe(401);
		for (const user of [observer, { token }]) {
			expect((await api('works/ratings', filter, user)).body).toMatchObject({ followingVotes: 0, followingReviews: 0, reviews: [] });
		}
		await api('mute/create', { userId: peer.id }, viewer);
		expect(await friends()).toMatchObject({ followingVotes: 0, followingReviews: 0, reviews: [] });
		await api('mute/delete', { userId: peer.id }, viewer);
		const unscored = await rate(0, peer, 0, '只有短评', shared.version);
		expect(await friends()).toMatchObject({ followingVotes: 0, followingReviews: 1, followingAverage: 0 });
		await rate(0, peer, 9, '', unscored.version);
		expect(await friends()).toMatchObject({ count: 2, followingVotes: 0, followingReviews: 0, reviews: [] });
		await api('following/delete', { userId: peer.id }, viewer);
		await rate(1, viewer, 8, '画面很好');
		expect(await peers()).toHaveLength(1);
		await api('blocking/create', { userId: viewer.id }, peer);
		expect(await peers()).toEqual([]);
	});

	test('review threads, visibility, retries, ranking and moderation', async () => {
		const category = {
			id: 'game', parent: '', name: '游戏', icon: 'books', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
			works: [{ tag: '月下幻境', characters: [], episodes: 0, description: '' }],
		};
		const save = async (hidden: boolean) => {
			const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
			expect((await api('admin/update-meta', { interestRevision, interestCategories: [{ ...category, hidden }] }, rootUser)).status).toBe(204);
		};
		await save(false);
		const workId = (await api('works/search', { query: '月下幻境' }, observer)).body[0].id;
		const entry = { workId, version: null, status: 'doing', score: 9, review: ' 结局很意外 ', spoiler: true } as const;
		const saveReview = (await api('works/rate', entry, alice)).body;
		const profile = () => api('works/showcase', { userId: alice.id }, bob);
		expect((await profile()).body).toEqual([]);
		const ratings = async () => (await api('works/ratings', { workId, sort: 'hot' }, bob)).body.reviews;
		const { reviewId } = (await ratings())[0];
		const target = { workId, reviewId };
		const like = { ...target, action: 'like' } as const;
		expect((await api('works/interact', like, alice)).status).toBe(400);
		expect((await api('works/interact', like)).status).not.toBe(204);
		const reply = { ...target, action: 'reply', replyId: randomUUID(), body: '伏笔藏在开头' } as const;
		await Promise.all([like, like, reply, reply].map(async action => {
			expect((await api('works/interact', action, bob)).status).toBe(204);
		}));
		expect((await api('works/replies', target, alice)).body).toMatchObject([{ spoiler: true, body: reply.body }]);
		await api('works/interact', { ...target, action: 'unlike' }, bob);
		expect((await ratings())[0]).toMatchObject({ likes: 0, liked: false });
		await api('works/interact', like, bob);
		const notices = async () => (await api('i/notifications', { markAsRead: false, includeTypes: ['workLike', 'workReply'] }, alice)).body;
		await expect.poll(async () => (await notices()).length).toBe(2);
		expect(await notices()).toEqual(expect.arrayContaining([
			expect.objectContaining({ type: 'workLike', workPath: '/works/' + workId + '?review=' + reviewId }),
			expect.objectContaining({ type: 'workReply', workPath: '/works/' + workId + '?review=' + reviewId + '&reply=' + reply.replyId }),
		]));
		const updated = (await api('works/rate', { ...entry, version: saveReview.version, showcase: true, score: 7 }, alice)).body;
		expect((await profile()).body).toMatchObject([{ review: '', spoiler: true, score: 7 }]);
		expect((await profile()).body[0]).not.toHaveProperty('status');
		const other = (await api('works/rate', { ...entry, review: '配乐很好' }, bob)).body;
		expect((await ratings())[0]).toMatchObject({ reviewId, likes: 1, replies: 1, liked: true });
		expect((await api('works/ratings', { workId }, bob)).body.reviews[0].user.id).toBe(bob.id);
		const remove = { ...target, action: 'deleteReply', replyId: reply.replyId } as const;
		expect((await api('works/interact', remove, alice)).status).toBe(400);
		expect((await api('blocking/create', { userId: bob.id }, alice)).status).toBe(200);
		expect((await api('works/replies', target, bob)).status).toBe(400);
		expect((await profile()).body).toEqual([]);
		const reviewer = await signup();
		const reviewerRole = await role(rootUser, { isModerator: true });
		await api('admin/roles/assign', { userId: reviewer.id, roleId: reviewerRole.id }, rootUser);
		expect((await api('works/interact', remove, reviewer)).status).toBe(204);
		expect((await api('blocking/delete', { userId: bob.id }, alice)).status).toBe(200);
		expect((await api('works/interact', reply, bob)).status).toBe(400);
		expect((await api('works/replies', target, alice)).body).toEqual([]);
		const moderate = { ...target, action: 'moderate' } as const;
		expect((await api('works/interact', moderate, bob)).status).toBe(400);
		expect((await api('works/interact', moderate, reviewer)).status).toBe(204);
		expect((await profile()).body).toEqual([]);
		expect((await api('works/interact', like, bob)).status).toBe(400);
		const mine = (await api('works/library', { workId }, alice)).body.items[0];
		expect(mine).toMatchObject({ score: 7, review: '', status: 'doing' });
		expect(mine.version).not.toBe(updated.version);
		const recreated = (await api('works/rate', { ...entry, version: mine.version }, alice)).body;
		expect(recreated.reviewId).not.toBe(reviewId);
		expect((await api('works/replies', target, bob)).status).toBe(400);
		expect((await api('works/replies', { workId, reviewId: recreated.reviewId! }, bob)).body).toEqual([]);
		for (const [user, version] of [[alice, recreated.version], [bob, other.version]] as const) {
			await api('works/rate', { ...entry, version, status: 'none', review: '', score: 0 }, user);
		}
		expect(await db.query('SELECT * FROM work_interaction WHERE "reviewId" = $1', [reviewId])).toEqual([]);
	});

	test('catalogue shelves use real releases, disjoint picks and public category totals', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const [{ today, future, old }] = await db.query(`SELECT to_char(day, 'YYYY-MM-DD') today,
			to_char(day + 1, 'YYYY-MM-DD') future, to_char(day - 100, 'YYYY-MM-DD') old
			FROM (SELECT (now() AT TIME ZONE 'Asia/Shanghai')::date AS day) d`);
		const category = { id: 'screen', parent: '', name: '影视', icon: 'books', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false };
		const works = [old, today, today, future, old].map((releaseDate, index) => ({
			tag: '书架作品' + index, characters: [], episodes: 0, description: '', releaseDate, featured: index === 0,
		}));
		const child = { ...category, id: 'film', parent: category.id, name: '电影', works };
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category, child] }, rootUser)).status).toBe(204);
		const get = async () => (await api('works/discover', { category: child.id }, observer)).body;
		const shelves = await get();
		expect(shelves.hot).toEqual([]);
		expect(shelves.categories).toEqual([{ id: child.id, count: 5 }]);
		expect(shelves.season).toMatchObject([{ tag: works[0].tag }]);
		expect(shelves.fresh).toMatchObject([{ releaseDate: today }, { releaseDate: today }]);
		expect(shelves.daily).toHaveLength(2);
		expect(new Set([...shelves.daily, ...shelves.season, ...shelves.fresh].map(w => w.id)).size).toBe(5);
		expect((await get()).daily).toEqual(shelves.daily);
	});

	test('private interest states, public short reviews, concurrent edits and withdrawal', async () => {
		const category = {
			id: 'game', parent: '', name: '游戏', icon: 'books', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
			works: [{ tag: '逐月冒险', characters: [], episodes: 0, description: '' }],
		};
		const save = async (hidden: boolean) => {
			const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
			expect((await api('admin/update-meta', { interestRevision, interestCategories: [{ ...category, hidden }] }, rootUser)).status).toBe(204);
		};
		await save(false);
		const workId = (await api('works/search', { query: '逐月冒险' }, observer)).body[0].id;
		const entry = { workId, version: null, status: 'doing', score: 9, review: ' 结局很意外 ', spoiler: true } as const;
		expect((await api('works/rate', entry)).status).not.toBe(200);
		expect((await api('works/library', {})).status).not.toBe(200);
		expect((await api('works/rate', { ...entry, score: 11 }, alice)).status).toBe(400);
		expect((await api('works/rate', { ...entry, review: '字'.repeat(501) }, alice)).status).toBe(400);
		const results = await Promise.all([0, 1].map(() => api('works/rate', entry, alice)));
		expect(results.map(item => item.status).sort()).toEqual([200, 400]);
		const library = (await api('works/library', {}, alice)).body;
		expect((await api('works/library', { query: '《逐月·冒险》' }, alice)).body.items).toEqual(library.items);
		expect(library).toMatchObject({ doing: 1, rated: 1, items: [{ score: 9, status: 'doing', review: '结局很意外' }] });
		expect((await api('works/library', {}, bob)).body.items).toHaveLength(0);
		const version = library.items[0].version;
		const other = await api('works/rate', { ...entry, score: 6, review: '', status: 'none' }, bob);
		expect(other.status).toBe(200);
		const discovery = (await api('works/discover', { category: 'game' }, observer)).body;
		expect(discovery.hot).toMatchObject([{ id: workId, average: 7.5, count: 2 }]);
		expect(discovery.reviews).toMatchObject([{ user: { id: alice.id }, spoiler: true, review: '' }]);
		expect((await api('works/discover', { category: 'film' }, observer)).body.hot).toHaveLength(0);
		expect((await api('works/search', { query: '逐月冒险' }, observer)).body).toMatchObject([{ average: 7.5, count: 2 }]);
		expect((await api('works/score-history', { workId })).status).not.toBe(200);
		expect((await api('works/score-history', { workId }, bob)).body).toMatchObject([{ score: 6, baseline: false }]);
		const summary = (await api('works/ratings', { workId }, observer)).body;
		expect(summary).toMatchObject({ average: 7.5, count: 2, distribution: [0, 0, 1, 0, 1], reviews: [{ spoiler: true, user: { id: alice.id } }] });
		expect(summary.reviews[0]).not.toHaveProperty('status');
		expect(summary.reviews[0]).not.toHaveProperty('version');
		expect((await api('mute/create', { userId: alice.id }, bob)).status).toBe(204);
		expect((await api('works/ratings', { workId }, bob)).body.reviews).toHaveLength(0);
		expect((await api('works/discover', {}, bob)).body.reviews).toHaveLength(0);
		await api('mute/delete', { userId: alice.id }, bob);
		const second = await api('works/rate', { ...entry, version: other.body.version, score: 6, review: '旅途', spoiler: false }, bob);
		expect(second.status).toBe(200);
		const mark = await api('works/rate', { ...entry, version, status: 'done' }, alice);
		expect((await api('works/score-history', { workId }, alice)).body).toMatchObject([{ score: 9 }]);
		const both = (await api('works/ratings', { workId }, alice)).body.reviews;
		const focused = (await api('works/ratings', { workId, reviewUserId: alice.id }, bob)).body;
		expect(focused.reviews[0].user.id).toBe(alice.id);
		expect(both).toMatchObject([
			{ user: { id: bob.id }, review: '旅途' },
			{ user: { id: alice.id }, review: '结局很意外', updatedAt: summary.reviews[0].updatedAt },
		]);
		await db.manager.update(MiUser, { id: alice.id }, { requireSigninToViewContents: true });
		try {
			expect((await api('works/ratings', { workId })).status).toBe(401);
			expect((await api('works/ratings', { workId }, observer)).body.reviews).toHaveLength(2);
		} finally {
			await db.manager.update(MiUser, { id: alice.id }, { requireSigninToViewContents: false });
		}
		await api('works/rate', { ...entry, version: second.body.version, score: 6, review: '' }, bob);
		const update = await api('works/rate', { ...entry, score: 0, review: '', version: mark.body.version }, alice);
		expect(update.status).toBe(200);
		expect((await api('works/score-history', { workId }, alice)).body).toMatchObject([{ score: 0 }, { score: 9 }]);
		expect((await api('works/ratings', { workId }, observer)).body).toMatchObject({ count: 1, average: 6, reviews: [] });
		expect((await api('works/library', { filter: 'rated' }, alice)).body.items).toHaveLength(0);
		const remove = { ...entry, score: 0, review: '', status: 'none', version: update.body.version } as const;
		expect((await api('works/rate', remove, alice)).body.version).toBeNull();
		expect((await api('works/library', {}, alice)).body.items).toHaveLength(0);
		await save(true);
		expect((await api('works/discover', {}, observer)).body).toEqual({ hot: [], reviews: [], daily: [], season: [], fresh: [], categories: [] });
		expect((await api('works/score-history', { workId }, alice)).status).toBe(400);
		expect((await api('works/ratings', { workId }, observer)).status).toBe(400);
		expect((await api('works/rate', entry, alice)).status).toBe(400);
		expect((await api('works/library', {}, bob)).body.items).toHaveLength(0);
	});

	test('member lookup is opt-in, scoped to the searching member and idempotent', async () => {
		const category = {
			id: 'anime', parent: '', name: '动画', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
			works: [{ tag: '星海', characters: ['云'], episodes: 2, description: '' }],
		};
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser)).status).toBe(204);
		const options = { provider: 'bangumi', enabled: false, hours: 6, keywords: '', onDemand: true } as const;
		const request = { provider: 'bangumi', query: '星海' } as const;
		expect((await api('works/sources', {}, alice)).body).toEqual([]);
		expect((await api('works/lookup', request, alice)).status).toBe(400);
		expect((await api('works/lookup', request)).status).not.toBe(200);
		expect((await api('admin/update-work-sync', options, alice)).status).toBe(403);
		expect((await api('admin/update-work-sync', options, rootUser)).status).toBe(204);
		expect((await api('works/sources', {}, alice)).body).toEqual(['bangumi']);
		const subject = { id: 64312, date: '2023-05-01', name_cn: '星海新篇', type: 2, nsfw: false, eps: 12 };
		const service = new WorkSyncService(db, {
			async send(url: string) {
				return { json: async () => url.includes('/search/') ? { data: [
					subject, { ...subject, id: 64313, name_cn: '星海_EP1' }, { ...subject, id: 64314, name_cn: '星海_云' },
					{ ...subject, id: 64315, name_cn: '星海' },
				] } : subject };
			},
		} as unknown as HttpRequestService, redis);
		const repo = db.getRepository(MiWorkSync);
		try {
			const candidates = await service.lookup(alice.id, 'bangumi', '星海');
			expect(candidates).toHaveLength(1);
			expect(await service.lookup(alice.id, 'bangumi', '《星海·新篇》（2023）')).toHaveLength(1);
			expect(await service.lookup(alice.id, 'bangumi', '星海 / 新篇')).toHaveLength(1);
			expect(await service.lookup(alice.id, 'bangumi', '星海新篇 2024')).toEqual([]);
			const ticket = candidates![0].ticket;
			expect(await service.importWork(bob.id, ticket)).toBeNull();
			expect((await api('works/search', { query: subject.name_cn }, observer)).body).toHaveLength(0);
			await repo.update({ provider: 'bangumi' }, { onDemand: false });
			expect(await service.importWork(alice.id, ticket)).toBeNull();
			await repo.update({ provider: 'bangumi' }, { onDemand: true });
			const ids = await Promise.all([service.importWork(alice.id, ticket), service.importWork(alice.id, ticket)]);
			expect(ids[0]).toBeTruthy();
			expect(ids[1]).toBe(ids[0]);
			expect((await api('works/search', { query: subject.name_cn }, observer)).body).toHaveLength(1);
			expect((await service.lookup(alice.id, 'bangumi', '星海'))![0].workId).toBe(ids[0]);
			subject.nsfw = true;
			await repo.update({ provider: 'bangumi' }, { nextRun: new Date(0) });
			await service.run();
			expect((await api('works/search', { query: subject.name_cn }, observer)).body).toHaveLength(0);
		} finally {
			await repo.delete({ provider: 'bangumi' });
		}
	});

	test('manga and novels stay out of catalogue lookup', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const interestCategories = ['manga', 'novel'].map(id => ({
			id, parent: '', name: id, icon: 'books', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
		}));
		expect((await api('admin/update-meta', { interestRevision, interestCategories }, rootUser)).status).toBe(204);
		const repo = db.getRepository(MiWorkSync);
		await repo.upsert({ provider: 'bangumi', enabled: false, onDemand: true, hours: 6, keywords: '', nextRun: new Date(), revision: randomUUID() }, ['provider']);
		const subjects = ['漫画', '小说'].map((platform, i) => ({ type: 1, platform, name: '云图' + platform, id: 11110 + i, nsfw: false }));
		const service = new WorkSyncService(db, {
			async send(url: string) {
				if (url.includes('/search/')) return { json: async () => ({ data: subjects }) };
				if (url.endsWith('/persons')) return { json: async () => [{ id: 111, name: '晴', type: 1, relation: '作者' }] };
				if (url.endsWith('/subjects')) return { json: async () => [{ type: 1, id: 22111, relation: '单行本', name: '云图 01' }] };
				return { json: async () => subjects.find(s => url.endsWith('/' + s.id)) };
			},
		} as unknown as HttpRequestService, redis);
		try {
			expect(await service.lookup(alice.id, 'bangumi', '云图')).toEqual([]);
			for (const category of ['manga', 'novel']) {
				expect(await service.lookup(alice.id, 'bangumi', '云图', category)).toBeNull();
			}
		} finally {
			await repo.delete({ provider: 'bangumi' });
			await db.query('DELETE FROM community_work WHERE "sourceUrl" = ANY($1::text[])', [subjects.map(s => 'https://bgm.tv/subject/' + s.id)]);
		}
	});

	test('books and music stay out of catalogue lookup', async () => {
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const interestCategories = ['book', 'music'].map(id => ({
			id, parent: '', name: id, icon: 'books', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false,
		}));
		expect((await api('admin/update-meta', { interestRevision, interestCategories }, rootUser)).status).toBe(204);
		const config = { provider: 'neodb', enabled: false, hours: 6, keywords: '', onDemand: true } as const;
		expect((await api('admin/update-work-sync', config, rootUser)).status).toBe(400);
		// A previously enabled source must still filter its results.
		await db.getRepository(MiWorkSync).upsert({ ...config, nextRun: new Date(), revision: randomUUID() }, ['provider']);
		expect((await api('admin/update-work-sync', { ...config, provider: 'bangumi', enabled: true }, rootUser)).status).toBe(400);
		const edition = { type: 'Edition', title: '风之声', uuid: 'a'.repeat(22), author: ['风铃作者'], isbn: '1234567890' };
		const album = { type: 'Album', title: edition.title, uuid: 'b'.repeat(22), artist: ['风铃乐团'] };
		const service = new WorkSyncService(db, {
			async send(url: string) {
				return { json: async () => url.includes('/book/') ? edition : url.includes('/album/') ? album : { data: [edition, album] } };
			},
		} as unknown as HttpRequestService, redis);
		try {
			expect(await service.lookup(alice.id, 'neodb', '风铃')).toEqual([]);
			for (const category of ['book', 'music']) {
				expect(await service.lookup(alice.id, 'neodb', '风铃', category)).toBeNull();
			}
		} finally {
			await db.getRepository(MiWorkSync).delete({ provider: 'neodb' });
		}
	});

	test('cross-source matches preserve old links, allow undo and quarantine conflicting seasons', async () => {
		const repo = db.getRepository(MiWorkSync);
		const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
		const category = { id: 'anime', parent: '', name: '动画', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false };
		expect((await api('admin/update-meta', { interestRevision, interestCategories: [category] }, rootUser)).status).toBe(204);
		const bgm = { id: 83432, name_cn: '星辰之旅', infobox: [{ key: '动画制作', value: '星空' }], type: 2, nsfw: false, date: '2025-02-03', eps: 12 };
		const neo = {
			uuid: '5pbd4BxJ5TYmRhqDaWMYoD', title: '星辰旅途', type: 'TVSeason', genre: ['animation'], year: '2025', episode_count: 12,
			external_resources: [{ url: 'https://bgm.tv/subject/83432' }],
		};
		const service = new WorkSyncService(db, {
			async send(url: string) {
				const item = url.includes('api.bgm.tv') ? bgm : neo;
				return { json: async () => url.includes('search') ? { data: [item] } : item };
			},
		} as unknown as HttpRequestService, redis);
		const add = async (provider: 'bangumi' | 'neodb') => {
			const results = await service.lookup(alice.id, provider, '星辰');
			return service.importWork(alice.id, results![0].ticket);
		};
		const search = async (query: string) => (await api('works/search', { query }, observer)).body;
		try {
			for (const provider of ['bangumi', 'neodb'] as const) {
				await repo.upsert({ provider, enabled: false, onDemand: true, hours: 6, keywords: '', nextRun: new Date(), revision: randomUUID() }, ['provider']);
			}
			const primary = await add('bangumi');
			expect(primary).toBeTruthy();
			expect(await add('neodb')).toBe(primary);
			expect(await search('星辰旅途')).toMatchObject([{ id: primary }]);
			expect(await search('《星辰·旅途》 2025')).toMatchObject([{ id: primary }]);
			expect(await search('星辰旅途 2024')).toEqual([]);
			expect(await search('星辰')).toHaveLength(1);
			expect((await api('admin/work-links', { state: 'linked' }, alice)).status).toBe(403);
			const [link] = (await api('admin/work-links', { state: 'linked' }, rootUser)).body;
			expect(link.explicit).toBe(true);
			const workId = link.work.id;
			const detail = (await api('works/show', { workId }, observer)).body;
			expect(detail.id).toBe(primary);
			expect(detail.linkedSources).toEqual(['https://neodb.social/tv/season/' + neo.uuid]);
			expect(detail.mediaInfo).toBe('制作：星空 · 类型：animation');
			const vote = { workId, version: null, score: 8, status: 'want', review: '', spoiler: false } as const;
			expect((await api('works/rate', vote, alice)).status).toBe(200);
			expect((await api('works/rate', { ...vote, workId: detail.id }, alice)).status).toBe(400);
			expect((await api('works/ratings', { workId: detail.id }, observer)).body).toMatchObject({ count: 1, average: 8 });
			expect((await api('works/library', { workId: detail.id }, alice)).body.items).toMatchObject([{ score: 8 }]);
			expect((await api('works/library', { query: '《星辰旅途》 2025' }, alice)).body.items).toMatchObject([{ score: 8 }]);
			const split = { workId, targetId: link.target!.id, expected: 'linked', action: 'separate' } as const;
			expect((await api('admin/review-work-link', split, alice)).status).toBe(403);
			expect((await api('admin/review-work-link', split, rootUser)).status).toBe(204);
			expect((await api('admin/review-work-link', split, rootUser)).status).toBe(400);
			expect(await search('星辰')).toHaveLength(2);
			expect((await api('works/show', { workId }, observer)).body.id).toBe(workId);
			expect((await api('works/show', { workId: detail.id }, observer)).body).toMatchObject({ mediaInfo: '制作：星空', fieldSources: [] });
			expect((await api('works/ratings', { workId }, observer)).body.count).toBe(0);
			expect((await api('works/ratings', { workId: detail.id }, observer)).body.count).toBe(1);
			const original = (await api('works/rate', vote, bob)).body;
			const reader = await signup({ username: 'linkreader' });
			await api('works/preference', { workId, action: 'hide' }, reader);
			const relink = { ...split, action: 'linked', expected: 'separate', previousId: detail.id } as const;
			expect((await api('admin/review-work-link', relink, rootUser)).status).toBe(204);
			await db.query('UPDATE community_work SET visible = false WHERE id = $1', [workId]);
			const recommendations = async () => (await api('works/recommendations', {}, reader)).body;
			expect((await recommendations()).hidden).toMatchObject([{ id: detail.id }]);
			expect((await recommendations()).items.some(item => item.id === detail.id)).toBe(false);
			await api('works/preference', { workId: detail.id, action: 'restore' }, reader);
			expect((await recommendations()).items.some(item => item.id === detail.id)).toBe(true);
			await db.query('UPDATE community_work SET visible = true WHERE id = $1', [workId]);
			expect((await api('works/rate', { ...vote, workId: detail.id, status: 'done', version: original.version }, bob)).status).toBe(200);
			expect((await api('admin/review-work-link', split, rootUser)).status).toBe(204);
			expect((await api('works/score-history', { workId }, bob)).body).toMatchObject([{ score: 8 }]);
			expect((await api('works/library', { workId }, bob)).body.items).toMatchObject([{ score: 8, status: 'done' }]);
			expect((await api('works/ratings', { workId: detail.id }, observer)).body.count).toBe(1);
			const first = (await api('works/rate', { ...vote, workId: detail.id, score: 6, review: '最初的星辰' }, rootUser)).body;
			const thread = { workId: detail.id, reviewId: first.reviewId! };
			expect((await api('works/update-library', { items: [{ workId: detail.id, version: first.version!, status: 'want', memo: '保留原版本笔记' }] }, rootUser)).status).toBe(204);
			expect((await api('works/interact', { ...thread, action: 'reply', replyId: randomUUID(), body: '喜欢这部作品' }, alice)).status).toBe(204);
			const duplicate = (await api('works/rate', { ...vote, score: 9 }, rootUser)).body;
			expect((await api('admin/review-work-link', relink, rootUser)).status).toBe(204);
			const edited = await api('works/rate', { ...vote, score: 9, version: duplicate.version, review: '星辰' }, rootUser);
			expect(edited.status).toBe(200);
			expect((await api('admin/review-work-link', split, rootUser)).status).toBe(204);
			expect((await api('works/replies', thread, alice)).body).toMatchObject([{ body: '喜欢这部作品' }]);
			expect((await api('admin/review-work-link', relink, rootUser)).status).toBe(204);
			const month = async () => (await api('works/ranking', { board: 'month', category: 'anime' }, observer)).body.items;
			expect(await month()).toMatchObject([{ work: { id: detail.id, average: 8.3, count: 3 } }]);
			const cleared = await api('works/rate', { ...vote, review: '星辰', score: 0, version: edited.body.version }, rootUser);
			expect(cleared.status).toBe(200);
			expect(await month()).toHaveLength(0);
			expect((await api('works/rate', { ...vote, score: 0, version: cleared.body.version }, rootUser)).status).toBe(200);
			expect(await month()).toHaveLength(0);
			expect((await api('admin/review-work-link', split, rootUser)).status).toBe(204);
			expect((await api('works/library', { workId: detail.id }, rootUser)).body.items[0]).toMatchObject({ memo: '保留原版本笔记', review: '', score: 0 });
			neo.title = '星辰第三季';
			neo.uuid = '6pbd4BxJ5TYmRhqDaWMYoD';
			neo.episode_count = 24;
			expect(await add('neodb')).toBe('pending');
			const [pending] = (await api('admin/work-links', { state: 'pending' }, rootUser)).body;
			expect(await search('星辰第三季')).toHaveLength(0);
			expect((await api('works/show', { workId: pending.work.id }, observer)).status).toBe(400);
			expect((await api('admin/review-work-link', { ...split, workId: pending.work.id, expected: 'pending' }, rootUser)).status).toBe(204);
			expect(await search('星辰第三季')).toHaveLength(1);
			const rebind = { workId, expected: 'separate', previousId: link.target!.id, action: 'linked', targetId: pending.work.id } as const;
			expect((await api('admin/review-work-link', { ...rebind, previousId: workId }, rootUser)).status).toBe(400);
			expect((await api('admin/review-work-link', rebind, rootUser)).status).toBe(204);
			expect((await api('works/show', { workId }, observer)).body.id).toBe(pending.work.id);

			bgm.id++;
			bgm.name_cn = '星辰月光';
			neo.title = '星辰月色';
			neo.uuid = '7pbd4BxJ5TYmRhqDaWMYoD';
			neo.external_resources = [{ url: 'https://bgm.tv/subject/' + bgm.id }];
			neo.episode_count = 12;
			const second = await add('neodb');
			expect(await add('bangumi')).toBe(second);
			const sourceUrl = 'https://bgm.tv/subject/' + bgm.id;
			const [source] = await db.query<{ id: string }[]>('SELECT id FROM community_work WHERE "sourceUrl" = $1', [sourceUrl]);
			const role = { id: 47, name: '星月', original: '月', main: true, actors: [], summary: '', image: '' };
			const schedule = { checkedAt: new Date().toISOString(), dates: [{ n: 1, day: '2025-02-03' }] };
			await db.query('UPDATE community_work SET "castData" = $2, "episodeSchedule" = $3 WHERE id = $1', [source.id, JSON.stringify([role]), schedule]);
			await db.query('UPDATE community_work SET "castData" = $2 WHERE id = $1', [second, '[]']);
			const show = async (id: string) => (await api('works/show', { workId: id, characterId: role.id }, observer)).body;
			const combined = await show(source.id);
			expect(combined).toEqual(await show(second!));
			expect(combined).toMatchObject({ id: second, cast: [role], mediaInfo: '类型：animation · 制作：星空' });
			expect(combined.schedule).toEqual(schedule.dates);
			expect(combined.fieldSources).toEqual(expect.arrayContaining([
				{ field: 'episodeSchedule', sourceUrl },
				{ field: 'cast', sourceUrl }, { field: 'mediaInfo.制作', sourceUrl },
			]));
			for (const key of ['castData', 'lockedFields', 'matchState', 'episodeSchedule']) expect(combined).not.toHaveProperty(key);
			await db.query('UPDATE community_work SET "lockedFields" = $2, "mediaInfo" = $3 WHERE id = $1', [second, ['mediaInfo'], '']);
			expect((await show(second!)).mediaInfo).toBe('');
			await db.query('UPDATE community_work SET "lockedFields" = $2 WHERE id = $1', [second, []]);
			await db.query('UPDATE community_work SET visible = false WHERE id = $1', [source.id]);
			expect(await show(second!)).toMatchObject({ mediaInfo: '', linkedSources: [], fieldSources: [], cast: [], schedule: [] });
			expect((await api('works/show', { workId: source.id }, observer)).status).toBe(400);
			await db.query('UPDATE community_work SET visible = true WHERE id = $1', [source.id]);
			expect((await show(second!)).mediaInfo).toBe('制作：星空');
			bgm.infobox = [{ key: '导演', value: '星河' }];
			await repo.update({ provider: 'neodb' }, { nextRun: new Date(Date.now() + 60000) });
			for (let i = 0; i < 2; i++) {
				await db.query('UPDATE community_work SET "syncedAt" = $2 WHERE id = $1', [source.id, new Date(0)]);
				await repo.update({ provider: 'bangumi' }, { enabled: true, nextRun: new Date(0) });
				await service.run();
				expect(await show(second!)).toMatchObject({ mediaInfo: '导演：星河 · 制作：星空', cast: [role], count: 0 });
			}
			await db.query('UPDATE community_work SET "syncedAt" = $2 WHERE id = $1', [source.id, new Date(0)]);
			bgm.eps = 18;
			await repo.update({ provider: 'bangumi' }, { enabled: true, nextRun: new Date(0) });
			await repo.update({ provider: 'neodb' }, { nextRun: new Date(Date.now() + 60000) });
			await service.run();
			const flagged = (await api('admin/work-links', { state: 'pending', query: '星辰月光' }, rootUser)).body;
			expect(flagged).toHaveLength(1);
			expect(flagged[0].target?.id).toBe(second);
			expect(await show(second!)).toMatchObject({ mediaInfo: '', linkedSources: [], cast: [], fieldSources: [] });
		} finally {
			await repo.delete({ provider: 'bangumi' });
			await repo.delete({ provider: 'neodb' });
		}
	});

	test('curators can correct, lock, withdraw and restore imported titles without stale or public writes', async () => {
		const category = { id: 'anime', parent: '', name: '动画', icon: 'movie', cover: '', topics: [], keywords: [], hidden: false, featured: false, home: false };
		const directory = async (hidden: boolean, conflict = false) => {
			const { interestRevision } = (await api('admin/meta', {}, rootUser)).body;
			const works = conflict ? [{ tag: '夜航记', characters: [], description: '' }] : [];
			return (await api('admin/update-meta', { interestRevision, interestCategories: [{ ...category, hidden, works }] }, rootUser)).status;
		};
		expect(await directory(false)).toBe(204);
		const subject = { type: 2, id: 73211, name_cn: '夜航记', eps: 12, nsfw: false, date: '2021-04-05', summary: '', images: { large: '' } };
		const repo = db.getRepository(MiWorkSync);
		const service = new WorkSyncService(db, {
			async send(url: string) {
				return { json: async () => url.endsWith('/calendar') ? [{ items: [subject] }] : url.includes('/search/') ? { data: [subject] } : subject };
			},
		} as unknown as HttpRequestService, redis);
		const run = async () => {
			await repo.upsert({ provider: 'bangumi', enabled: true, hours: 6, keywords: '', nextRun: new Date(0), revision: randomUUID() }, ['provider']);
			await service.run();
		};
		const admin = async (hidden = false) => (await api('admin/work-links', { state: 'single', query: '夜航记', hidden }, rootUser)).body[0];
		try {
			await run();
			const { work, revision } = await admin();
			const workId = work.id;
			const edit = { title: '夜航纪', aliases: '月光下', mediaInfo: '独立发行', year: 2021, total: 12, cover: '', description: '第一季', lockedFields: [] };
			const change = { workId, revision, edit: { ...edit, lockedFields: ['year'] as ['year'] } };
			expect((await api('admin/update-work', change, alice)).status).toBe(403);
			expect((await api('admin/update-work', { ...change, edit: { ...edit, cover: 'http://example.org/image' } }, rootUser)).status).toBe(400);
			const saves = await Promise.all([0, 1].map(() => api('admin/update-work', change, rootUser)));
			expect(saves.map(r => r.status).sort()).toEqual([204, 400]);
			expect((await admin()).lockedFields).toEqual(['title', 'aliases', 'mediaInfo', 'description', 'year']);
			subject.eps = 16;
			subject.name_cn = '来源更新';
			await run();
			const [record] = (await api('works/search', { query: edit.aliases }, observer)).body;
			expect(record).toMatchObject({ title: edit.title, total: 16, id: workId, tag: '夜航记' });
			expect(record).not.toHaveProperty('lockedFields');
			const curated = { ...edit, total: 12, cover: 'https://lain.bgm.tv/curated.jpg', lockedFields: ['year', 'description', 'title', 'aliases', 'mediaInfo'] as const };
			expect((await api('admin/update-work', {
				workId, revision: (await admin()).revision, edit: { ...curated, lockedFields: [...curated.lockedFields] },
			}, rootUser)).status).toBe(204);
			subject.date = '2022-09-30';
			subject.summary = '来源简介';
			subject.images.large = 'https://lain.bgm.tv/imported.jpg';
			await run();
			expect((await api('works/show', { workId }, observer)).body).toMatchObject({
				id: workId, year: 2021, releaseDate: '2021-04-05', total: 12, cover: curated.cover, description: edit.description,
			});
			expect((await api('works/search', { query: edit.mediaInfo }, observer)).body).toMatchObject([{ id: workId, mediaInfo: edit.mediaInfo }]);
			await repo.update({ provider: 'bangumi' }, { onDemand: true });
			expect(await service.lookup(alice.id, 'bangumi', subject.name_cn)).toMatchObject([{ workId, title: edit.title, year: edit.year }]);
			expect((await api('admin/update-work', { workId, revision: (await admin()).revision, hidden: true }, rootUser)).status).toBe(204);
			await run();
			expect(await directory(false)).toBe(204);
			expect(await directory(false, true)).toBe(400);
			expect(await service.lookup(alice.id, 'bangumi', subject.name_cn)).toEqual([]);
			expect((await api('works/search', { query: edit.aliases }, observer)).body).toHaveLength(0);
			expect((await api('works/show', { workId }, observer)).status).toBe(400);
			const endpoint = new UpdateWork(db, service);
			const user = await db.manager.findOneByOrFail(MiUser, { id: rootUser.id }) as MiLocalUser;
			const restore = async () => endpoint.exec({ workId, revision: (await admin(true)).revision, hidden: false }, user, null);
			expect(await directory(true)).toBe(204);
			await expect(restore()).rejects.toMatchObject({ code: 'WORK_RESTRICTED' });
			expect(await directory(false)).toBe(204);
			subject.nsfw = true;
			await expect(restore()).rejects.toMatchObject({ code: 'WORK_RESTRICTED' });
			subject.nsfw = false;
			await restore();
			expect((await api('admin/update-work', { workId, revision: (await admin()).revision, edit: { ...edit, cover: curated.cover } }, rootUser)).status).toBe(204);
			await run();
			expect((await api('works/show', { workId }, observer)).body).toMatchObject({
				title: subject.name_cn, year: 2022, releaseDate: subject.date, total: 16, cover: subject.images.large, description: subject.summary,
			});
		} finally {
			await repo.delete({ provider: 'bangumi' });
		}
	});

	test('filters my likes and replies before pagination without exposing personal views', async () => {
		const owner = await signup();
		const parent = await post(bob, { text: 'first' });
		const newer = await post(bob, { text: 'second' });
		const other = await post(bob, { text: 'not liked' });
		for (const [noteId, reaction] of [[parent.id, '❤'], [newer.id, '👍'], [other.id, '🎉']] as const) {
			expect((await api('notes/reactions/create', { noteId, reaction }, owner)).status).toBe(204);
		}
		const muted = await signup();
		const mutedPost = await post(muted, { text: 'muted' });
		expect((await api('notes/reactions/create', { noteId: mutedPost.id, reaction: '❤' }, owner)).status).toBe(204);
		expect((await api('mute/create', { userId: muted.id }, owner)).status).toBe(204);
		const all = await api('users/reactions', { userId: owner.id, limit: 1 }, owner);
		expect(all.body.map(item => item.note.id)).toEqual([other.id]);
		const likes = { userId: owner.id, likesOnly: true, limit: 1 };
		const first = await api('users/reactions', likes, owner);
		expect(first.body.map(item => item.note.id)).toEqual([newer.id]);
		const next = await api('users/reactions', { ...likes, untilId: first.body[0].id }, owner);
		expect(next.body.map(item => item.note.id)).toEqual([parent.id]);
		expect((await api('users/reactions', likes, alice)).body).toEqual([]);

		const one = await post(owner, { text: 'first reply', replyId: parent.id });
		const two = await post(owner, { text: 'second reply', replyId: newer.id });
		await post(owner, { text: 'more recent original' });
		const replies = { userId: owner.id, repliesOnly: true, limit: 1 };
		expect((await api('users/notes', replies, owner)).body.map(item => item.id)).toEqual([two.id]);
		expect((await api('users/notes', { ...replies, untilId: two.id }, owner)).body.map(item => item.id)).toEqual([one.id]);
		expect((await api('users/notes', replies, alice)).body).toEqual([]);
	});

	test('daily permissions are inherited by members and staff, invitation issuance requires explicit permission', async () => {
		const member = await signup();
		const moderator = await signup();
		const staff = await role(rootUser, { isModerator: true });
		expect((await api('admin/roles/assign', { userId: moderator.id, roleId: staff.id }, rootUser)).status).toBe(204);
		const query = '日常权限测试';
		const visible = await post(member, { text: query });
		const hidden = await post(member, { text: query, visibility: 'specified', visibleUserIds: [bob.id] });
		expect((await api('notes/search', { query })).status).toBe(401);
		const memberResults = (await api('notes/search', { query }, observer)).body.map(note => note.id);
		expect(memberResults).toContain(visible.id);
		expect(memberResults).not.toContain(hidden.id);
		expect((await api('notes/search', { query: '  ' }, observer)).status).toBe(400);
		for (const user of [member, moderator, rootUser]) {
			const account = (await api('i', {}, user)).body;
			expect(account.isAdmin).toBe(user === rootUser);
			expect(account.isModerator).toBe(user !== member);
			expect(account.policies).toMatchObject({
				canSearchNotes: true, canSearchUsers: true, canInvite: false, canPublicNote: true,
				driveCapacityMb: 100, maxFileSizeMb: 100, noteDraftLimit: 30, scheduledNoteLimit: 5,
				clipLimit: 30, noteEachClipsLimit: 1000,
				chatAvailability: 'available', canCreateChannel: true, canUpdateBioMedia: true, ltlAvailable: true,
			});
			for (const key of ['userListLimit', 'wordMuteLimit'] as const) {
				expect(account.policies[key]).toBeGreaterThan(0);
			}
			const results = (await api('notes/search', { query }, user)).body.map(note => note.id);
			expect(results).toContain(visible.id);
			if (user !== member) expect(results).not.toContain(hidden.id);
			expect((await api('users/search', { query: member.username }, user)).body.some(row => row.id === member.id)).toBe(true);
			expect((await api('invite/create', {}, user)).status).toBe(403);
			expect((await api('admin/invite/create', { count: 2 }, user)).status).toBe(403);
			expect((await api('admin/invite/list', {}, user)).status).toBe(user === member ? 403 : 200);
		}
		const limited = await role(rootUser, {}, { canSearchNotes: { priority: 1, useDefault: false, value: false } });
		await api('admin/roles/assign', { userId: member.id, roleId: limited.id }, rootUser);
		expect((await api('notes/search', { query }, member)).body).toMatchObject({ error: { code: 'UNAVAILABLE' } });
		const issuer = await role(rootUser, {}, { canInvite: { priority: 1, useDefault: false, value: true } });
		expect((await api('admin/roles/assign', { userId: member.id, roleId: issuer.id }, rootUser)).status).toBe(204);
		expect((await api('admin/invite/create', {}, member)).status).toBe(403);
		const ticket = (await api('invite/create', {}, member)).body;
		expect(ticket.code).toBeTruthy();
		expect((await api('invite/delete', { inviteId: ticket.id }, moderator)).status).toBe(204);
		for (const user of [moderator, rootUser]) {
			const params = { userId: user.id, roleId: issuer.id };
			expect((await api('admin/roles/assign', params, rootUser)).status).toBe(204);
			try {
				expect((await api('admin/invite/create', { count: 2 }, user)).body).toHaveLength(2);
			} finally {
				expect((await api('admin/roles/unassign', params, rootUser)).status).toBe(204);
			}
			expect((await api('admin/invite/create', {}, user)).status).toBe(403);
		}
	});

	test('cloud drafts preserve ordered attachments and reject late cleanup or updates from another device', async () => {
		const user = await signup();
		const ids: string[] = [];
		for (let n = 0; n < 9; n++) ids.unshift((await uploadFile(user, { postMedia: true })).body!.id);
		await api('drive/files/update', { fileId: ids[4], isSensitive: true, comment: '第五张' }, user);
		const created = await api('notes/drafts/create', { text: '九图', fileIds: ids }, user);
		expect(created.status).toBe(200);
		const draftId = created.body.createdDraft.id;
		expect(created.body.createdDraft.revision).toBe(1);
		const params = { draftId, ifRevision: 1 };
		const updated = await api('notes/drafts/update', { ...params, text: '另一台设备' }, user);
		expect(updated.body.updatedDraft.revision).toBe(2);
		expect((await api('notes/drafts/delete', params, user)).body).toMatchObject({ error: { code: 'DRAFT_CHANGED' } });
		expect((await api('notes/drafts/update', { ...params, text: '过期' }, user)).body).toMatchObject({ error: { code: 'DRAFT_CHANGED' } });
		const latest = (await api('notes/drafts/list', {}, user)).body[0];
		expect(latest.text).toBe('另一台设备');
		expect(latest.files?.map(f => f.id)).toEqual(ids);
		expect(latest.files?.[4]).toMatchObject({ isSensitive: true, comment: '第五张' });
		expect((await api('notes/drafts/delete', { draftId, ifRevision: 2 }, user)).status).toBe(204);
	});

	test('scheduled posts share the cloud draft quota and release a slot on deletion', async () => {
		const user = await signup();
		const scheduledAt = Date.now() + 86_400_000;
		const create = (schedule = false) => api('notes/drafts/create', {
			text: '创作草稿', ...(schedule ? { scheduledAt, isActuallyScheduled: true } : {}),
		}, user);
		const scheduledIds: string[] = [];
		try {
			for (let i = 0; i < 5; i++) {
				const res = await create(true);
				expect(res.status).toBe(200);
				scheduledIds.push(res.body.createdDraft.id);
			}
			expect((await create(true)).body).toMatchObject({ error: { code: 'TOO_MANY_SCHEDULED_NOTES' } });
			for (let i = 0; i < 25; i++) expect((await create()).status).toBe(200);
			expect((await create()).body).toMatchObject({ error: { code: 'TOO_MANY_DRAFTS' } });
		} finally {
			for (const draftId of scheduledIds) await api('notes/drafts/delete', { draftId }, user);
		}
		for (let i = 0; i < 5; i++) expect((await create()).status).toBe(200);
		expect((await create()).body).toMatchObject({ error: { code: 'TOO_MANY_DRAFTS' } });
	});

	test('filters keyword and tag searches before paging and uses score plus ID for popular results', async () => {
		const viewer = await signup();
		const query = '星海旅人';
		const text = '#' + query;
		expect((await api('notes/search', { query, searchMode: 'media' }, viewer)).status).toBe(200);
		const image = (await uploadFile(alice)).body!.id;
		const doc = (await uploadFile(alice, { blob: new Blob(['sample'], { type: 'text/plain' }), name: 'guide.txt' })).body!.id;
		const media = await post(alice, { text, fileIds: [image] });
		await post(alice, { text, fileIds: [doc] });
		const poll = await post(alice, { text, poll: { choices: ['上午', '下午'] } });
		const latest = await post(alice, { text });
		await post(alice, { text, visibility: 'specified', visibleUserIds: [bob.id], fileIds: [image] });
		const muted = await signup();
		await post(muted, { text, poll: { choices: ['甲', '乙'] } });
		await api('mute/create', { userId: muted.id }, viewer);
		await api('notes/reactions/create', { noteId: media.id, reaction: '🎉' }, viewer);

		for (const byTag of [true, false]) {
			const page = async (searchMode: 'media' | 'poll' | 'popular', untilId?: string, untilScore?: number) => {
				const params = { searchMode, limit: 1, untilId, untilScore };
				const result = byTag ? await api('notes/search-by-tag', { tag: query, ...params }, viewer)
					: await api('notes/search', { query, ...params }, viewer);
				expect(result.status).toBe(200);
				return result.body[0];
			};
			expect((await page('media')).id).toBe(media.id);
			expect((await page('poll')).id).toBe(poll.id);
			const first = await page('popular');
			expect(first).toMatchObject({ id: media.id, searchScore: 1 });
			const second = await page('popular', first.id, first.searchScore);
			expect(second).toMatchObject({ id: latest.id, searchScore: 0 });
			expect((await page('popular', second.id, second.searchScore)).id).toBe(poll.id);
			const params = { searchMode: 'popular' as const, untilScore: 1, untilDate: 1000000000000 };
			const old = byTag ? await api('notes/search-by-tag', { tag: query, ...params }, viewer)
				: await api('notes/search', { query, ...params }, viewer);
			expect(old.body).toEqual([]);
		}
	});

	test('grouped plaza streams send only a pointer for replies and preserve self continuations', async () => {
		const parent = await post(alice, { text: '第一话' });
		const received: { type: string; body: { id: string } }[] = [];
		const socket = await connectStream(alice, 'localTimeline', message => {
			received.push({ type: message.type, body: message.body });
		}, { groupReplies: true, withRenotes: false });
		try {
			const reply = await post(bob, { text: '讨论', replyId: parent.id });
			const continuation = await post(alice, { text: '第二话', replyId: parent.id });
			await expect.poll(() => received.some(m => m.body.id === continuation.id && m.type === 'note')).toBe(true);
			await expect.poll(() => received.filter(m => m.body.id === reply.id)).toEqual([
				{ type: 'discussion', body: { id: reply.id, parentId: parent.id } },
			]);
		} finally {
			socket.close();
		}
	});

	test('reply anchors require the correct parent and a visible target', async () => {
		const parent = await post(alice, { text: '画展' });
		const other = await post(alice, { text: '新番' });
		const child = await post(bob, { text: '报名', replyId: parent.id });
		const params = { noteId: parent.id, targetId: child.id };
		expect((await api('notes/replies', params, alice)).body.map(note => note.id)).toEqual([child.id]);
		expect((await api('notes/replies', { ...params, noteId: other.id }, alice)).body).toEqual([]);
		const hidden = await post(bob, { text: '仅自己和指定用户', replyId: parent.id, visibility: 'specified', visibleUserIds: [alice.id] });
		expect((await api('notes/replies', { ...params, targetId: hidden.id }, await signup())).body).toEqual([]);
		await api('notes/delete', { noteId: child.id }, bob);
		expect((await api('notes/replies', params, alice)).body).toEqual([]);
	});

	test('Chinese punctuation delimits indexed topics on create, reply and edit', async () => {
		const note = await post(alice, { text: '#动画，来聊聊。 #番剧。' });
		const reply = await post(bob, { text: '#动画！', replyId: note.id });
		const ids = async (tag: string) => (await api('notes/search-by-tag', { query: [[tag]] }, bob)).body.map(n => n.id);
		expect(await ids('动画')).toEqual([reply.id, note.id]);
		expect(await ids('番剧')).toContain(note.id);
		const edited = await api('notes/update', { noteId: note.id, updateMode: 'patch', expectedRevision: 0, text: '#新番（春季）' }, alice);
		expect(edited.status).toBe(200);
		expect(await ids('新番')).toContain(note.id);
		expect(await ids('动画')).toEqual([reply.id]);
	});

	test('topic feed combines tags without duplicates, respects visibility and paginates by note', async () => {
		const first = await post(alice, { text: '#读书' });
		const second = await post(alice, { text: '#摄影' });
		const both = await post(alice, { text: '#读书 #摄影' });
		await post(alice, { text: '#摄影', visibility: 'specified', visibleUserIds: [rootUser.id] });
		const query = [['读书'], ['摄影']];
		const recent = await api('notes/search-by-tag', { query, limit: 2 }, bob);
		expect(recent.status).toBe(200);
		expect(recent.body.map(n => n.id)).toEqual([both.id, second.id]);
		const older = await api('notes/search-by-tag', { query, untilId: second.id }, bob);
		expect(older.body.map(n => n.id)).toEqual([first.id]);
		const intersection = await api('notes/search-by-tag', { query: [['读书', '摄影']] }, bob);
		expect(intersection.body.map(n => n.id)).toEqual([both.id]);
		const mixed = await api('notes/search-by-tag', { query: [['读书', '摄影'], ['另一话题']] }, bob);
		expect(mixed.body.map(n => n.id)).toEqual([both.id]);
	});

	test('topic discovery hides non-public and channel posts even when readable by the viewer', async () => {
		const visible = await post(alice, { text: '#小站发现' });
		await post(alice, { text: '#小站发现', visibility: 'home' });
		const directed = await post(alice, { text: '#小站发现', visibility: 'specified', visibleUserIds: [bob.id] });
		const channel = await api('channels/create', { name: 'discovery' }, alice);
		expect(channel.status).toBe(200);
		await post(alice, { text: '#小站发现', localOnly: true, channelId: channel.body.id });
		const query = [['小站发现'], ['空话题']];
		const normal = await api('notes/search-by-tag', { query }, bob);
		expect(normal.body.map(n => n.id)).toContain(visible.id);
		expect(normal.body.map(n => n.id)).not.toContain(directed.id);
		const discover = await api('notes/search-by-tag', { query, publicOnly: true }, bob);
		expect(discover.body.map(n => n.id)).toEqual([visible.id]);
	});

	test('valid percent signs in topic names do not suppress other subscriptions', async () => {
		const normal = await post(alice, { text: '#周末计划' });
		const percent = await post(alice, { text: '#100％开心' });
		const single = await api('notes/search-by-tag', { tag: '100%开心' }, bob);
		expect(single.body.map(n => n.id)).toEqual([percent.id]);
		const combined = await api('notes/search-by-tag', { query: [['周末计划'], ['100％开心']] }, bob);
		expect(combined.body.map(n => n.id)).toEqual([percent.id, normal.id]);
	});

	test('public group discovery excludes owned and private rooms before pagination', async () => {
		const makeRoom = async (user: Misskey.entities.SignupResponse) => {
			const room = (await api('chat/rooms/create', { name: 'discovery test' }, user)).body;
			const result = await api('chat/rooms/update-settings', {
				roomId: room.id, discoverability: 'public', joinPolicy: 'request_required', allowJoinRequest: true,
			}, user);
			expect(result.status).toBe(200);
			return room;
		};
		const other = await makeRoom(bob);
		await makeRoom(alice);
		// New groups are always public. Recreate a legacy private row for this filter test.
		const legacy = await makeRoom(bob);
		expect(legacy.discoverability).toBe('public');
		await db.getRepository(MiChatRoom).update(legacy.id, { discoverability: 'private' });
		const found = await api('chat/rooms/discover', { query: 'discovery test', limit: 1 }, alice);
		expect(found.body.map(room => room.id)).toEqual([other.id]);
	});

	test('repeated HTTP deletion changes the author count only once', async () => {
		const author = await signup();
		await post(author, { text: 'keep' });
		const note = await post(author, { text: 'delete', localOnly: true });
		const before = await db.getRepository(MiUser).findOneByOrFail({ id: author.id });
		const responses = await Promise.all([api('notes/delete', { noteId: note.id }, author), api('notes/delete', { noteId: note.id }, author)]);
		expect(responses.some(response => response.status === 204)).toBe(true);
		expect(responses.every(response => [204, 400].includes(response.status))).toBe(true);
		const after = await db.getRepository(MiUser).findOneByOrFail({ id: author.id });
		expect(after.notesCount).toBe(before.notesCount - 1);
	});

	test('patch preserves audience, files and reply target; no-op does not create history', async () => {
		const parent = await post(alice, { text: 'parent' });
		const note = await post(alice, { text: 'before', visibility: 'home', replyId: parent.id, localOnly: true });
		const first = await api('notes/update', { noteId: note.id, updateMode: 'patch', expectedRevision: 0, text: 'after' }, alice);
		expect(first.status).toBe(200);
		expect(first.body.updatedNote).toMatchObject({ id: note.id, revision: 1, replyId: parent.id, visibility: 'home', localOnly: true });
		const noOp = await api('notes/update', { noteId: note.id, updateMode: 'patch', expectedRevision: 1, text: 'after' }, alice);
		expect(noOp.status).toBe(200);
		const history = await api('notes/history', { noteId: note.id }, alice);
		expect(history.body.map(version => version.revision)).toEqual([1, 0]);
		expect(history.body.map(version => version.note.text)).toEqual(['after', 'before']);
	});

	test('concurrent edits have one winner and retain exactly one new revision', async () => {
		const note = await post(alice, { text: 'before' });
		const results = await Promise.all(['one', 'two'].map(text => api('notes/update', { noteId: note.id, updateMode: 'patch', expectedRevision: 0, text }, alice)));
		expect(results.map(result => result.status).sort()).toEqual([200, 400]);
		const conflict = results.find(result => result.status !== 200)!;
		expect(castAsError(conflict.body).error.code).toBe('NOTE_VERSION_CONFLICT');
		expect(await db.getRepository(MiNoteRevision).countBy({ noteId: note.id })).toBe(2);
	});

	test('revision and post changes roll back together when snapshot insertion fails', async () => {
		const note = await post(alice, { text: 'before' });
		await db.query(`CREATE FUNCTION fail_revision_insert() RETURNS trigger AS $$ BEGIN IF NEW.revision = 1 AND NEW.snapshot->>'text' = 'rollback' THEN RAISE EXCEPTION 'injected failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
		await db.query(`CREATE TRIGGER fail_revision BEFORE INSERT ON note_revision FOR EACH ROW EXECUTE FUNCTION fail_revision_insert()`);
		try {
			const result = await api('notes/update', { noteId: note.id, updateMode: 'patch', text: 'rollback' }, alice);
			expect(result.status).toBe(500);
			expect(await db.getRepository(MiNoteRevision).countBy({ noteId: note.id })).toBe(0);
			expect(await db.getRepository(MiNote).findOneBy({ id: note.id })).toMatchObject({ text: 'before', revision: 0 });
		} finally {
			await db.query('DROP TRIGGER fail_revision ON note_revision');
			await db.query('DROP FUNCTION fail_revision_insert()');
		}
	});

	test('direct replies unlock without boosting discovery and the final deletion revokes access', async () => {
		const tag = 'eventlock' + Date.now();
		const normal = await post(alice, { text: '#' + tag + ' ordinary', cw: '剧透' });
		const locked = await post(alice, { text: '#' + tag + ' $[replyVisible hidden]' });
		const read = async () => (await api('notes/show', { noteId: locked.id }, bob)).body;
		const parent = await post(alice, { text: 'parent', replyId: locked.id });
		await post(bob, { text: 'nested', replyId: parent.id });
		expect((await read()).text).not.toContain('hidden');
		const first = await post(bob, { text: 'first', replyId: locked.id });
		const last = await post(bob, { text: 'last', replyId: locked.id });
		await post(bob, { text: 'ordinary', replyId: normal.id });
		expect((await read()).text).toContain('hidden');
		expect((await api('notes/show', { noteId: locked.id }, observer)).body.text).not.toContain('hidden');
		await expect.poll(async () => (await read()).repliesCount).toBe(3);
		for (const byTag of [true, false]) {
			const page = async (untilId?: string, untilScore?: number) => {
				const params = { searchMode: 'popular' as const, limit: 1, untilId, untilScore };
				return (byTag ? await api('notes/search-by-tag', { tag, ...params }, bob)
					: await api('notes/search', { query: tag, ...params }, bob)).body[0];
			};
			const top = await page();
			expect(top).toMatchObject({ id: normal.id, searchScore: 1 });
			expect(await page(top.id, top.searchScore)).toMatchObject({ id: locked.id, searchScore: 0, repliesCount: 3 });
		}
		await api('notes/delete', { noteId: first.id }, bob);
		expect((await read()).text).toContain('hidden');
		await api('notes/delete', { noteId: last.id }, bob);
		expect((await read()).text).not.toContain('hidden');
		await post(bob, { text: 'quote', renoteId: locked.id });
		expect((await read()).text).not.toContain('hidden');
	});

	test('historical hidden blocks stay author-only, even after viewer comments', async () => {
		const note = await post(alice, { text: 'public $[replyVisible secret-before]' });
		await api('notes/update', { noteId: note.id, updateMode: 'patch', text: 'public $[replyVisible secret-after]' }, alice);
		const reply = await post(bob, { text: 'comment', replyId: note.id });
		const visible = await api('notes/show', { noteId: note.id }, bob);
		expect(visible.body.text).toContain('secret-after');
		const thread = await api('notes/replies-thread', { noteId: note.id }, bob);
		expect(thread.body.items.find(item => item.id === reply.id)?.reply?.text).toContain('secret-after');
		const anonymousThread = await api('notes/replies-thread', { noteId: note.id });
		expect(anonymousThread.status).toBe(401);
		expect(JSON.stringify(anonymousThread.body)).not.toContain('secret-after');
		const history = await api('notes/history', { noteId: note.id }, bob);
		expect(JSON.stringify(history.body)).not.toContain('secret-');
		const authorHistory = await api('notes/history', { noteId: note.id }, alice);
		expect(JSON.stringify(authorHistory.body)).toContain('secret-before');
		await api('notes/delete', { noteId: reply.id }, bob);
		const revoked = await api('notes/show', { noteId: note.id }, bob);
		expect(revoked.body.text).not.toContain('secret-after');
	});

	test('private history and deleted histories are unavailable', async () => {
		const note = await post(alice, { text: 'private', visibility: 'specified', visibleUserIds: [] });
		await api('notes/update', { noteId: note.id, updateMode: 'patch', text: 'private edited' }, alice);
		expect((await api('notes/history', { noteId: note.id }, bob)).status).toBe(400);
		await api('notes/delete', { noteId: note.id }, alice);
		expect(await db.getRepository(MiNoteRevision).countBy({ noteId: note.id })).toBe(0);
	});

	test('thread pagination preserves targets and excludes quotes and invisible paths', async () => {
		const root = await post(alice, { text: 'root' });
		const first = await post(alice, { text: 'first', replyId: root.id });
		const second = await post(alice, { text: 'second', replyId: first.id });
		const third = await post(bob, { text: 'third', replyId: second.id });
		await post(alice, { text: 'quote', renoteId: first.id });
		const hidden = await post(alice, { text: 'hidden', replyId: first.id, visibility: 'specified', visibleUserIds: [] });
		const bridged = await post(alice, { text: 'unreachable', replyId: first.id });
		await db.getRepository(MiNote).update(bridged.id, { replyId: hidden.id });
		const firstPage = await api('notes/replies-thread', { noteId: first.id, limit: 1 }, bob);
		expect(firstPage.status).toBe(200);
		expect(firstPage.body.items[0].id).toBe(third.id);
		expect(firstPage.body.hasMore).toBe(true);
		const next = await api('notes/replies-thread', { noteId: first.id, limit: 10, untilId: firstPage.body.nextCursor! }, bob);
		expect(next.body.items.map(item => item.id)).toEqual([second.id]);
		expect(JSON.stringify([firstPage.body, next.body])).not.toContain(bridged.id);

		const nested = await post(alice, { text: 'nested', replyId: third.id });
		const sibling = await post(bob, { text: 'other branch', replyId: second.id });
		const branch = { noteId: first.id, conversationId: third.id, oldestFirst: true, limit: 2 };
		const context = await api('notes/replies-thread', branch, bob);
		expect(context.body.items.map(item => item.id)).toEqual([second.id, third.id]);
		expect(context.body.hasMore).toBe(true);
		const continuation = await api('notes/replies-thread', { ...branch, sinceId: context.body.nextCursor! }, bob);
		expect(continuation.body.items.map(item => item.id)).toEqual([nested.id]);
		expect(continuation.body.hasMore).toBe(false);
		for (const conversationId of [hidden.id, bridged.id, root.id]) {
			const unavailable = await api('notes/replies-thread', { ...branch, conversationId }, bob);
			expect(unavailable.body.items).toEqual([]);
		}
		expect((await api('notes/replies-thread', { ...branch, conversationId: sibling.id }, bob)).body.items.map(item => item.id)).toEqual([second.id, sibling.id]);
		const oldest = await api('notes/replies-thread', { noteId: first.id, limit: 1, authorOnly: true, oldestFirst: true }, bob);
		expect(oldest.body.items.map(item => item.id)).toEqual([second.id]);
		expect(oldest.body.hasMore).toBe(true);
		const newer = await api('notes/replies-thread', { noteId: first.id, sinceId: oldest.body.nextCursor!, authorOnly: true, oldestFirst: true }, bob);
		expect(newer.body.items.map(item => item.id)).toEqual([nested.id]);
		expect(newer.body.items[0].replyId).toBe(third.id);
		expect(newer.body.hasMore).toBe(false);
		const newest = await api('notes/replies-thread', { noteId: first.id, authorOnly: true }, bob);
		expect(newest.body.items.map(item => item.id)).toEqual([nested.id, second.id]);
	});
	test('history pagination follows revision order even when record IDs are reversed', async () => {
		const note = await post(alice, { text: 'first' });
		await api('notes/update', { noteId: note.id, updateMode: 'patch', text: 'second' }, alice);
		const versions = await db.getRepository(MiNoteRevision).findBy({ noteId: note.id });
		const baseline = versions.find(item => item.revision === 0)!;
		const edited = versions.find(item => item.revision === 1)!;
		const ids = [baseline.id, edited.id].sort();
		await db.getRepository(MiNoteRevision).update(baseline.id, { id: idService.gen(Date.now() - 10000) });
		await db.getRepository(MiNoteRevision).update(edited.id, { id: ids[0] });
		await db.getRepository(MiNoteRevision).update({ noteId: note.id, revision: 0 }, { id: ids[1] });
		const first = await api('notes/history', { noteId: note.id, limit: 1 }, alice);
		expect(first.body[0].revision).toBe(1);
		const next = await api('notes/history', { noteId: note.id, limit: 1, untilId: first.body[0].id }, alice);
		expect(next.body[0].revision).toBe(0);
	});

	test('historical file references stay associated and missing files do not block patching', async () => {
		const uploaded = await uploadFile(alice);
		expect(uploaded.status).toBe(200);
		const fileId = uploaded.body!.id;
		const note = await post(alice, { text: 'with file', fileIds: [fileId] });
		expect((await api('notes/update', { noteId: note.id, updateMode: 'patch', fileIds: [] }, alice)).status).toBe(200);
		const attached = await api('drive/files/attached-notes', { fileId }, alice);
		expect(attached.body.some(item => item.id === note.id)).toBe(true);
		await api('notes/update', { noteId: note.id, updateMode: 'patch', fileIds: [fileId] }, alice);
		await api('drive/files/delete', { fileId }, alice);
		const beforePatch = await db.getRepository(MiNote).findOneByOrFail({ id: note.id });
		expect((await api('notes/update', { noteId: note.id, updateMode: 'patch' }, alice)).status).toBe(200);
		expect(await db.getRepository(MiNote).findOneByOrFail({ id: note.id })).toMatchObject({ revision: beforePatch.revision, updatedAt: beforePatch.updatedAt });
		expect((await api('notes/update', { noteId: note.id, updateMode: 'patch', text: 'missing file retained' }, alice)).status).toBe(200);
	});

	test('author content policies prune invisible nodes before reaching their descendants', async () => {
		const root = await post(bob, { text: 'policy root' });
		const privateNode = await post(alice, { text: 'policy node', replyId: root.id });
		const descendant = await post(bob, { text: 'descendant', replyId: privateNode.id });
		const repository = db.getRepository(MiUser);
		try {
			await repository.update(alice.id, { requireSigninToViewContents: true });
			const anonymous = await api('notes/replies-thread', { noteId: root.id });
			expect(anonymous.status).toBe(401);
			expect((await api('notes/replies', { noteId: root.id, targetId: privateNode.id })).status).toBe(401);
			await repository.update(alice.id, { requireSigninToViewContents: false, makeNotesHiddenBefore: Math.floor(Date.now() / 1000) + 60 });
			expect((await api('notes/replies', { noteId: root.id, targetId: privateNode.id }, bob)).body).toEqual([]);
			expect((await api('notes/replies-thread', { noteId: root.id }, bob)).body.items).toEqual([]);
		} finally { await repository.update(alice.id, { requireSigninToViewContents: false, makeNotesHiddenBefore: null }); }
		expect((await api('notes/replies-thread', { noteId: root.id }, bob)).body.items.some(item => item.id === descendant.id)).toBe(true);
	});

	test('partial reads are owner-scoped, idempotent, bounded and consistent with grouped notifications', async () => {
		await api('notifications/flush', {}, alice);
		await api('notifications/flush', {}, bob);
		const note = await post(alice, { text: 'notification source' });
		const ownIds = [idService.gen(), idService.gen(), idService.gen()];
		const otherId = idService.gen();
		for (const id of ownIds) await redis.xadd(`notificationTimeline:${alice.id}`, '*', 'data', JSON.stringify({ id, createdAt: new Date().toISOString(), type: 'reaction', notifierId: bob.id, noteId: note.id, reaction: '❤' }));
		await redis.xadd(`notificationTimeline:${bob.id}`, '*', 'data', JSON.stringify({ id: otherId, createdAt: new Date().toISOString(), type: 'test' }));
		const first = await api('notifications/read', { notificationIds: [ownIds[0], otherId] }, alice);
		expect(first.body.unreadCount).toBe(2);
		expect((await api('notifications/read', { notificationIds: [ownIds[0]] }, alice)).body.unreadCount).toBe(2);
		expect(await redis.smembers(`seenNotifications:${alice.id}`)).toEqual([ownIds[0]]);
		const grouped = await api('i/notifications-grouped', { markAsRead: false }, alice);
		expect(grouped.body[0].isRead).toBe(false);
		await Promise.all([api('notifications/read', { notificationIds: ownIds.slice(1) }, alice), api('notifications/mark-all-as-read', {}, alice)]);
		expect((await api('i/notifications-grouped', { markAsRead: false }, alice)).body[0].isRead).toBe(true);
		expect((await api('i/notifications', { markAsRead: false }, bob)).body[0].isRead).toBe(false);
		await redis.sadd(`seenNotifications:${alice.id}`, 'expired-id');
		await redis.xtrim(`notificationTimeline:${alice.id}`, 'MAXLEN', 1);
		await api('i/notifications', { markAsRead: false }, alice);
		expect(await redis.smembers(`seenNotifications:${alice.id}`)).not.toContain('expired-id');
	});

	test('report resolution notifies the reporter once without internal report details', async () => {
		await api('notifications/flush', {}, alice);
		await api('users/report-abuse', { userId: bob.id, comment: 'private-report-details' }, alice);
		const reports = await api('admin/abuse-user-reports', {}, rootUser);
		const report = reports.body.find(item => item.comment === 'private-report-details')!;
		await Promise.all([api('admin/resolve-abuse-user-report', { reportId: report.id, resolvedAs: 'accept' }, rootUser), api('admin/resolve-abuse-user-report', { reportId: report.id, resolvedAs: 'reject' }, rootUser)]);
		await api('admin/resolve-abuse-user-report', { reportId: report.id }, rootUser);
		await expect.poll(async () => (await api('i/notifications', { markAsRead: false }, alice)).body.filter(item => item.type === 'abuseReportResolved').length).toBe(1);
		const notifications = await api('i/notifications', { markAsRead: false }, alice);
		expect(JSON.stringify(notifications.body)).not.toContain('private-report-details');
		// The reporter needs the deep link, but the reported account must not receive it.
		expect(notifications.body.find(item => item.type === 'abuseReportResolved')).toMatchObject({ reportId: report.id });
		expect(JSON.stringify((await api('i/notifications', { markAsRead: false }, bob)).body)).not.toContain(report.id);
	});

	test('updated streams pack hidden content for each viewer and revoke a deleted direct comment', async () => {
		const carol = await signup({ username: 'stream_carol' });
		const note = await post(alice, { text: 'public $[replyVisible stream-secret-before]' });
		const direct = await post(bob, { text: 'unlock', replyId: note.id });
		await post(carol, { text: 'reply to comment', replyId: direct.id });
		const guest = new WebSocket(`ws://127.0.0.1:${port}/streaming`);
		await expect(new Promise<void>((resolve, reject) => {
			guest.once('open', resolve);
			guest.once('error', reject);
		})).rejects.toThrow('403');
		const viewers = [alice.token, bob.token, carol.token];
		const sockets: WebSocket[] = [];
		const updates: Misskey.entities.Note[][] = viewers.map(() => []);
		try {
			for (const [index, token] of viewers.entries()) {
				const socket = new WebSocket(`ws://127.0.0.1:${port}/streaming?i=${token}`);
				sockets.push(socket);
				socket.on('message', data => {
					const message = JSON.parse(data.toString());
					if (message.type === 'noteUpdated' && message.body.id === note.id && message.body.type === 'updated') updates[index].push(message.body.body);
				});
				await new Promise<void>((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
				socket.send(JSON.stringify({ type: 'subNote', body: { id: note.id } }));
				await new Promise<void>(resolve => { socket.once('pong', () => resolve()); socket.ping(); });
			}
			await api('notes/update', { noteId: note.id, updateMode: 'patch', text: 'public $[replyVisible stream-secret-after]' }, alice);
			await expect.poll(() => updates.every(items => items.length > 0)).toBe(true);
			expect(updates[0].at(-1)!.text).toContain('stream-secret-after');
			expect(updates[1].at(-1)!.text).toContain('stream-secret-after');
			expect(JSON.stringify(updates.slice(2))).not.toContain('stream-secret-');
			updates[1] = [];
			await api('notes/delete', { noteId: direct.id }, bob);
			await expect.poll(() => updates[1].length).toBeGreaterThan(0);
			expect(JSON.stringify(updates[1])).not.toContain('stream-secret-');
		} finally { for (const socket of sockets) socket.close(); }
	});

	test('reports the depth limit even if author filtering leaves the page empty', async () => {
		const root = await post(alice, { text: 'deep discussion' });
		const source = await db.getRepository(MiNote).findOneByOrFail({ id: root.id });
		const ids = Array.from({ length: 101 }, () => idService.gen());
		await db.getRepository(MiNote).insert(ids.map((id, index) => ({
			...source, id, userId: index === 100 ? alice.id : bob.id,
			replyId: index === 0 ? root.id : ids[index - 1],
			replyUserId: index === 0 ? alice.id : bob.id,
		})));
		const result = await api('notes/replies-thread', { noteId: root.id, authorOnly: true }, bob);
		expect(result.body).toEqual({ items: [], nextCursor: null, hasMore: false, truncated: true });
	});

	test('large threads and histories stay paginated with a bounded response', async () => {
		const root = await post(alice, { text: 'performance root' });
		const source = await db.getRepository(MiNote).findOneByOrFail({ id: root.id });
		const notes = Array.from({ length: 1000 }, () => ({ ...source, id: idService.gen(), replyId: root.id, replyUserId: alice.id, repliesCount: 0 }));
		await db.getRepository(MiNote).insert(notes);
		await db.getRepository(MiNoteRevision).insert(Array.from({ length: 100 }, (_, revision) => ({
			id: idService.gen(), noteId: root.id, revision, schemaVersion: 1, createdAt: new Date(),
			snapshot: { text: `version ${revision}`, cw: null, fileIds: [], reactionAcceptance: null, replyVisibleContents: [] },
		})));
		const timings: Record<string, number[]> = { baselineReplies: [], repliesThread: [], history: [] };
		for (let sample = 0; sample < 10; sample++) {
			for (const key of Object.keys(timings)) {
				const start = performance.now();
				if (key === 'baselineReplies') {
					const result = await api('notes/replies', { noteId: root.id, limit: 20 }, bob);
					expect(result.body.length).toBe(20);
				} else if (key === 'repliesThread') {
					const result = await api('notes/replies-thread', { noteId: root.id, limit: 20 }, bob);
					expect(result.body.items.length).toBe(20);
					expect(result.body.hasMore).toBe(true);
				} else {
					const result = await api('notes/history', { noteId: root.id, limit: 20 }, bob);
					expect(result.body.length).toBe(20);
					expect(result.body[0].revision).toBe(99);
				}
				timings[key].push(Math.round((performance.now() - start) * 100) / 100);
			}
		}
		process.stdout.write(`COMMUNITY_PERFORMANCE ${JSON.stringify(timings)}\n`);
	});
});
