/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Test } from '@nestjs/testing';
import fetch, { Response } from 'node-fetch';
import { expect, test, vi } from 'vitest';
import { initExtraThreadPool } from '@/boot/common.js';
import { loadConfig } from '@/config.js';
import { ApRequestCreator } from '@/core/activitypub/ApRequestService.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import { QueueService } from '@/core/QueueService.js';
import { DI } from '@/di-symbols.js';
import { genRsaKeyPair } from '@/misc/gen-key-pair.js';
import { QueueProcessorModule } from '@/queue/QueueProcessorModule.js';
import { DeliverProcessorService } from '@/queue/processors/DeliverProcessorService.js';
import { InboxProcessorService } from '@/queue/processors/InboxProcessorService.js';
import { api, castAsError, host, initTestDb, origin, port, post, signup } from '../utils.js';

test('signed specified replies stay between the historical contacts', async () => {
	initExtraThreadPool(loadConfig());
	const db = await initTestDb(true);
	try {
		const root = await signup({ username: 'root' });
		expect((await api('admin/update-meta', { federation: 'specified' }, root)).status).toBe(204);
		expect((await api('admin/meta', {}, root)).body.limitedFederation).toBe(false);
		const local = await signup({ username: 'recipient' });
		const remote = await signup({ username: 'sender' });
		const other = await signup({ username: 'other' });
		expect((await api('following/create', { userId: remote.id }, local)).status).toBe(200);
		// The instance cache in Redis outlives a test database reset.
		const remoteHost = remote.id + '.invalid';
		const actor = 'https://' + remoteHost + '/users/sender';
		const keyId = actor + '#main-key';
		const keys = await genRsaKeyPair();
		await db.query(`UPDATE "user" SET host = $4, uri = $1, inbox = $2 WHERE id = $3`, [actor, actor + '/inbox', remote.id, remoteHost]);
		await db.query('INSERT INTO user_publickey ("userId", "keyId", "keyPem") VALUES ($1, $2, $3)', [remote.id, keyId, keys.publicKey]);
		expect((await api('admin/update-meta', { federation: 'none' }, root)).status).toBe(204);
		expect((await api('admin/meta', {}, root)).body.limitedFederation).toBe(true);
		expect((await api('admin/meta', {}, local)).status).toBe(403);

		expect((await api('users/report-abuse', { userId: remote.id, comment: 'Local moderation only' }, local)).status).toBe(204);
		const [report] = await db.query('SELECT id FROM abuse_user_report WHERE "targetUserId" = $1', [remote.id]);
		const forward = await api('admin/forward-abuse-user-report', { reportId: report.id }, root);
		expect(forward.status).toBe(403);
		expect(forward.body).toMatchObject({ error: { code: 'FORWARD_UNAVAILABLE' } });
		expect(await db.query('SELECT forwarded FROM abuse_user_report WHERE id = $1', [report.id])).toEqual([{ forwarded: false }]);

		const chat = await api('chat/messages/create-to-user', { toUserId: remote.id, text: 'local chat only' }, local);
		expect(castAsError(chat.body).error.code).toBe('CHAT_NOT_ALLOWED');

		const path = '/users/' + local.id + '/inbox';
		const submit = async (activity: object, tamper = false) => {
			const body = JSON.stringify(activity);
			const signed = await ApRequestCreator.createSignedPost({
				key: { privateKeyPem: keys.privateKey, keyId }, url: origin + path, body, additionalHeaders: {},
			});
			const res = await fetch('http://127.0.0.1:' + port + path, {
				method: 'POST', headers: { ...signed.request.headers, host }, body: tamper ? body + ' ' : body, redirect: 'error',
			});
			await res.text();
			return res.status;
		};
		if (process.env.WOWCOOL_LIMITED_FEDERATION !== '1') {
			expect(await submit({ actor })).toBe(403);
			return;
		}

		const first = await post(local, { text: 'hello', visibility: 'specified', visibleUserIds: [remote.id] });
		const to = [origin + '/users/' + local.id];
		const uri = 'https://' + remoteHost + '/notes/reply';
		const reply = {
			'@context': 'https://www.w3.org/ns/activitystreams',
			id: uri + '/activity', actor, type: 'Create', to,
			object: {
				type: 'Note', id: uri, attributedTo: actor, to, content: '<p>received</p>',
				inReplyTo: origin + '/notes/' + first.id,
				tag: [{ type: 'Mention', href: to[0], name: '@recipient@' + host }],
			},
		};
		expect(await submit(reply, true)).toBe(401);

		// Process just the signed job from loopback. Never start delivery workers.
		// A fresh default test DataSource would drop the fixtures created by the API server.
		const app = await Test.createTestingModule({ imports: [QueueProcessorModule] })
			.overrideProvider(DI.db).useValue(db).compile();
		try {
			await app.init();
			const requests = vi.spyOn(app.get(HttpRequestService), 'send').mockRejectedValue(new Error('Unexpected external request'));
			const queue = app.get(QueueService).inboxQueue;
			const processOne = async (activity: { id: string }) => {
				expect(await submit(activity)).toBe(202);
				const job = await vi.waitFor(async () => {
					const item = (await queue.getWaiting()).find(j => j.data.activity.id === activity.id);
					expect(item).toBeDefined();
					return item!;
				});
				try {
					expect(job.data.signature.keyId).toBe(keyId);
					return await app.get(InboxProcessorService).process(job);
				} finally {
					await job.remove();
				}
			};
			expect(await processOne(reply)).toBe('ok');
			const [row] = await db.query('SELECT id FROM note WHERE uri = $1', [uri]);
			const noteId = row.id;
			expect((await api('notes/show', { noteId }, local)).body).toMatchObject({
				text: 'received', replyId: first.id, visibility: 'specified', visibleUserIds: [local.id], canFederate: true,
			});
			const hidden = await api('notes/show', { noteId }, other);
			expect(hidden.body.isHidden).toBe(true);
			expect(hidden.body.text).toBeNull();
			expect((await api('notes/replies', { noteId: first.id }, local)).body.map(n => n.id)).toContain(noteId);
			const invalid = { ...reply, id: uri + '/other', cc: [origin + '/users/' + other.id] };
			expect(await processOne(invalid)).toContain('skip');
			const like = { type: 'Like', actor, id: actor + '/likes/1', object: reply.object.inReplyTo };
			const reactions = () => db.query('SELECT 1 FROM note_reaction WHERE "noteId" = $1 AND "userId" = $2', [first.id, remote.id]);
			expect(await processOne(like)).toBe('ok');
			expect(await reactions()).toHaveLength(1);
			const undo = { type: 'Undo', actor, id: like.id + '/undo', object: like };
			expect(await processOne(undo)).toBe('ok');
			expect(await reactions()).toHaveLength(0);
			expect(requests).not.toHaveBeenCalled();

			const answer = await post(local, { text: 'thanks', replyId: noteId, visibility: 'specified', visibleUserIds: [remote.id] });
			const outbound = await vi.waitFor(async () => {
				const jobs = await app.get(QueueService).deliverQueue.getWaiting();
				const job = jobs.find(j => j.data.limitedPeerId === remote.id && JSON.parse(j.data.content).object?.id === origin + '/notes/' + answer.id);
				expect(job).toBeDefined();
				return job!;
			});
			const deliver = app.get(DeliverProcessorService);
			// Suspension must affect the UI, stale composers and already queued jobs together.
			await db.query(`INSERT INTO instance (id, host, "firstRetrievedAt", "suspensionState")
				VALUES ($1, $2, now(), 'autoSuspendedForNotResponding')
				ON CONFLICT (host) DO UPDATE SET "suspensionState" = EXCLUDED."suspensionState"`, [remote.id, remoteHost]);
			const profile = () => api('users/show', { userId: remote.id }, local);
			expect((await profile()).body.canFederate).toBe(false);
			expect((await api('notes/show', { noteId }, local)).body.canFederate).toBe(false);
			expect((await api('notes/create', { text: 'blocked', replyId: noteId, visibility: 'specified', visibleUserIds: [remote.id] }, local)).status).toBe(400);
			expect(await deliver.process(outbound)).toContain('skip');
			expect((await api('notes/reactions/create', { noteId, reaction: '❤' }, local)).status).toBe(400);
			expect((await api('users/following', { userId: local.id }, local)).body.map(f => f.followeeId)).toContain(remote.id);
			expect(requests).not.toHaveBeenCalled();
			await db.query(`UPDATE instance SET "suspensionState" = 'none' WHERE host = $1`, [remoteHost]);
			expect((await profile()).body.canFederate).toBe(true);
			requests.mockResolvedValueOnce(new Response(null, { status: 202 }));
			expect(await deliver.process(outbound)).toBe('Success');
			expect(requests).toHaveBeenCalledTimes(1);
			const [url, options] = requests.mock.calls[0];
			expect(url).toBe(actor + '/inbox');
			expect(options?.redirect).toBe('error');
			expect(options?.headers?.signature).toContain(origin + '/users/' + local.id + '#main-key');
			expect(JSON.parse(String(options?.body)).object).toMatchObject({ inReplyTo: uri, to: [actor], cc: [] });

			const remove = { type: 'Delete', actor, id: uri + '/delete', object: { type: 'Tombstone', id: uri } };
			expect(await processOne(remove)).toContain('ok');
			expect(await db.query('SELECT 1 FROM note WHERE uri = $1', [uri])).toHaveLength(0);
			expect((await api('following/delete', { userId: remote.id }, local)).status).toBe(200);
			expect(await processOne(like)).toContain('skip');
			expect(await deliver.process(outbound)).toContain('skip');
			expect(requests).toHaveBeenCalledTimes(1);
			for (const job of await app.get(QueueService).deliverQueue.getWaiting()) {
				if (job.data.limitedPeerId === remote.id) await job.remove();
			}
		} finally {
			await app.close();
		}
	} finally {
		if (db.isInitialized) await db.destroy();
	}
}, 90000);
