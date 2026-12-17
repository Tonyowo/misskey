/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { MiDriveFile } from '@/models/DriveFile.js';
import { api, initTestDb, role, signup, startJobQueue } from '../utils.js';

test('device import respects permissions and does not create drive files', async () => {
	const queue = await startJobQueue();
	const db = await initTestDb(true);
	try {
		const rootUser = await signup({ username: 'root' });
		const bob = await signup();
		const user = await signup();
		const enable = { priority: 1, useDefault: false, value: true };
		const grant = await role(rootUser, {}, { canImportFollowing: enable, canImportMuting: enable, canImportBlocking: { ...enable, value: false } });
		await api('admin/roles/assign', { userId: user.id, roleId: grant.id }, rootUser);
		expect((await api('i/import-blocking', { contents: bob.username }, user)).status).toBe(403);
		expect((await api('i/import-muting', { contents: 'bad account' }, user)).status).toBe(400);
		expect((await api('i/import-following', { contents: bob.username }, user)).status).toBe(204);
		await expect.poll(async () => (await api('users/show', { userId: bob.id }, user)).body.isFollowing, { timeout: 5000 }).toBe(true);
		expect(await db.manager.countBy(MiDriveFile, { userId: user.id })).toBe(0);
	} finally {
		await queue.close();
		await db.destroy();
	}
}, 60000);
