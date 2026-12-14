/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { DataSource } from 'typeorm';
import type { entities } from 'misskey-js';
import { MiAbuseUserReport } from '@/models/AbuseUserReport.js';
import { MiUser } from '@/models/User.js';
import { MiModerationLog } from '@/models/ModerationLog.js';
import { api, initTestDb, role, signup } from '../utils.js';

describe('community moderation', () => {
	let db: DataSource;
	let root: entities.SignupResponse;
	let reviewer: entities.SignupResponse;
	let reporter: entities.SignupResponse;
	let target: entities.SignupResponse;

	beforeAll(async () => {
		db = await initTestDb(true);
		root = await signup({ username: 'root' });
		reviewer = await signup();
		reporter = await signup();
		target = await signup();
		const mod = await role(root, { isModerator: true, name: 'Reviewer' });
		await api('admin/roles/assign', { userId: reviewer.id, roleId: mod.id }, root);
	});

	afterAll(async () => { await db.destroy(); });

	async function createReport(comment: string) {
		expect((await api('users/report-abuse', { userId: target.id, comment }, reporter)).status).toBe(204);
		return (await db.getRepository(MiAbuseUserReport).findOneByOrFail({ comment })).id;
	}

	async function actions(reportId: string) {
		return db.getRepository(MiModerationLog).createQueryBuilder('log')
			.where("log.info ->> 'reportId' = :reportId", { reportId }).getMany();
	}

	test('summary and decisions are only available to moderators', async () => {
		const reportId = await createReport('ordinary');
		expect((await api('admin/abuse-report/summary', {}, reporter)).status).toBe(403);
		expect((await api('admin/review-abuse-user-report', { reportId, reason: 'test', resolvedAs: 'reject' }, target)).status).toBe(403);
		expect((await api('admin/review-abuse-user-report', { reportId, reason: 'test', resolvedAs: 'reject' }, reviewer)).status).toBe(409);
		expect((await api('admin/abuse-report/summary', {}, root)).body).toMatchObject({ unresolved: 1, reviewable: 0, averageSeconds: null });
	});

	test('a resolution and its independent review each produce one durable action', async () => {
		const previous = await createReport('earlier');
		const reportId = await createReport('disputed');
		const first = await api('i/abuse-reports', { limit: 1 }, reporter);
		expect(first.body).toEqual([{
			id: reportId, comment: 'disputed', createdAt: expect.any(String), resolved: false,
			resolvedAs: null, resolvedAt: null, reviewedAt: null,
		}]);
		expect((await api('i/abuse-reports', { limit: 1, untilId: reportId }, reporter)).body.map(r => r.id)).toEqual([previous]);
		expect((await api('i/abuse-reports', {}, target)).body).toEqual([]);
		expect((await api('i/abuse-reports', {}, root)).body).toEqual([]);
		const guest = await api('i/abuse-reports', {});
		expect(guest.status).toBe(400);
		expect(guest.body).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
		const resolve = () => api('admin/resolve-abuse-user-report', { reportId, resolvedAs: 'accept', reason: ' internal rationale ' }, root);
		expect((await Promise.all([resolve(), resolve()])).map(r => r.status).sort()).toEqual([204, 409]);
		const decision = { reportId, resolvedAs: 'reject', reason: 'after rechecking' } as const;
		expect((await api('admin/review-abuse-user-report', decision, root)).status).toBe(409);
		expect((await api('admin/review-abuse-user-report', { ...decision, reason: '   ' }, reviewer)).status).toBe(400);
		expect((await api('admin/abuse-report/summary', {}, root)).body.reviewable).toBe(0);
		expect((await api('admin/abuse-report/summary', {}, reviewer)).body.reviewable).toBe(1);
		const queue = await api('admin/abuse-user-reports', { state: 'reviewable' }, reviewer);
		expect(queue.body.map(item => item.id)).toEqual([reportId]);
		const single = await api('admin/abuse-user-reports', { reportId }, reviewer);
		expect(single.body.map(item => item.id)).toEqual([reportId]);
		const review = () => api('admin/review-abuse-user-report', decision, reviewer);
		expect((await Promise.all([review(), review()])).map(r => r.status).sort()).toEqual([204, 409]);
		const changed = await api('admin/abuse-user-reports', { state: 'changed' }, root);
		expect(changed.body[0]).toMatchObject({
			id: reportId, assigneeId: root.id, reviewerId: reviewer.id, initialResolvedAs: 'accept', resolvedAs: 'reject',
			resolutionReason: 'internal rationale', reviewReason: 'after rechecking',
			resolutionSeconds: expect.any(Number), resolvedAt: expect.any(String), reviewedAt: expect.any(String),
		});
		expect((await actions(reportId)).map(log => log.type).sort()).toEqual(['resolveAbuseReport', 'reviewAbuseReport']);
		expect((await api('admin/abuse-report/summary', {}, reviewer)).body).toMatchObject({
			resolved: 1, reviewed: 1, changed: 1, reviewable: 0, averageSeconds: expect.any(Number),
		});
		const notifications = await api('i/notifications', { markAsRead: false }, reporter);
		expect(JSON.stringify(notifications.body)).not.toContain('internal rationale');
		expect(JSON.stringify(notifications.body)).not.toContain('after rechecking');
		expect((await api('i/abuse-reports', { limit: 1 }, reporter)).body).toEqual([{
			id: reportId, comment: 'disputed', createdAt: expect.any(String), resolved: true,
			resolvedAs: 'reject', resolvedAt: expect.any(String), reviewedAt: expect.any(String),
		}]);
		const stored = await db.getRepository(MiAbuseUserReport).findOneByOrFail({ id: reportId });
		expect(stored.resolutionReason).toBeUndefined();
		expect(stored.reviewReason).toBeUndefined();
	});

	test('a later review uses its own date and treats a null original outcome as a decision', async () => {
		const start = (await api('admin/abuse-report/summary', {}, reviewer)).body;
		const reportId = await createReport('other');
		expect((await api('admin/resolve-abuse-user-report', { reportId }, root)).status).toBe(204);
		await db.getRepository(MiAbuseUserReport).update(reportId, { resolvedAt: new Date(Date.now() - 31 * 86400000) });
		expect((await api('admin/review-abuse-user-report', { reportId, resolvedAs: null, reason: 'unchanged' }, reviewer)).status).toBe(204);
		expect((await api('admin/abuse-report/summary', {}, reviewer)).body).toMatchObject({
			resolved: start.resolved, reviewed: start.reviewed + 1, changed: start.changed,
		});
		const nextId = await createReport('other changed');
		await api('admin/resolve-abuse-user-report', { reportId: nextId }, root);
		await api('admin/review-abuse-user-report', { reportId: nextId, resolvedAs: 'accept', reason: 'confirmed' }, reviewer);
		expect((await api('admin/abuse-report/summary', {}, reviewer)).body.changed).toBe(start.changed + 1);
	});

	test('legacy reports have no invented duration and cannot be re-decided', async () => {
		const reportId = await createReport('legacy');
		const start = (await api('admin/abuse-report/summary', {}, reviewer)).body;
		await db.getRepository(MiAbuseUserReport).update(reportId, { resolved: true, resolvedAs: 'accept' });
		const result = await api('admin/review-abuse-user-report', { reportId, reason: 'not eligible', resolvedAs: 'reject' }, reviewer);
		expect(result.status).toBe(409);
		expect((await api('admin/abuse-report/summary', {}, reviewer)).body).toEqual({ ...start, unresolved: start.unresolved - 1 });
	});

	test('only active public event announcements appear in discovery', async () => {
		const event = { title: '【活动】春日摄影', text: '#摄影', imageUrl: null };
		const visible = await api('admin/announcements/create', event, root);
		await api('admin/announcements/create', { ...event, title: '其他公告' }, root);
		await api('admin/announcements/create', { ...event, userId: reporter.id }, root);
		const existing = await api('admin/announcements/create', { ...event, forExistingUsers: true }, root);
		const newcomer = await signup();
		expect((await api('announcements', { communityEvents: true }, reporter)).body.map(a => a.id)).toEqual([existing.body.id, visible.body.id]);
		expect((await api('announcements', { communityEvents: true }, newcomer)).body.map(a => a.id)).toEqual([visible.body.id]);
		expect((await api('announcements', { communityEvents: true })).body.map(a => a.id)).toEqual([visible.body.id]);
	});

	test('prioritizes interest matches while respecting user filters', async () => {
		const tags = await signup();
		const other = await signup();
		const me = await signup();
		for (const user of [tags, other]) {
			await db.getRepository(MiUser).update(user.id, { tags: user === tags ? ['摄影'] : [], updatedAt: new Date(), isExplorable: true });
		}
		const suggested = async () => (await api('users/recommendation', { interests: ['摄影'] }, me)).body.map(u => u.id);
		expect((await suggested())[0]).toBe(tags.id);
		expect(await suggested()).not.toContain(me.id);
		await api('mute/create', { userId: tags.id }, me);
		expect(await suggested()).not.toContain(tags.id);
		expect(await suggested()).toContain(other.id);
		await api('blocking/create', { userId: me.id }, other);
		expect(await suggested()).not.toContain(other.id);
	});
});
