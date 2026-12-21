/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { mockDeep } from 'vitest-mock-extended';
import { AbuseReportService } from '@/core/AbuseReportService.js';
import type { QueueService } from '@/core/QueueService.js';
import type { UtilityService } from '@/core/UtilityService.js';
import type { AbuseUserReportsRepository, InstancesRepository, MiAbuseUserReport, MiUser, UsersRepository } from '@/models/_.js';

function setup() {
	const reports = mockDeep<AbuseUserReportsRepository>();
	const instances = mockDeep<InstancesRepository>();
	const users = mockDeep<UsersRepository>();
	const policy = mockDeep<UtilityService>();
	const queue = mockDeep<QueueService>();
	const service = new AbuseReportService(reports, users, instances, policy, mockDeep(), mockDeep(), mockDeep(), queue, mockDeep(), mockDeep(), mockDeep());
	const target = mockDeep<MiUser>({ host: 'site.invalid', inbox: 'https://site.invalid/inbox', uri: 'https://site.invalid/u' });
	reports.findOneByOrFail.mockResolvedValue(mockDeep<MiAbuseUserReport>({ id: 'r', targetUserHost: target.host, forwarded: false }));
	users.findOneBy.mockResolvedValue(target);
	instances.findOneBy.mockResolvedValue(null);
	policy.isFederationAllowedHost.mockReturnValue(true);
	policy.isFederationAllowedUri.mockReturnValue(true);
	return { reports, queue, target, forward: () => service.forward('r', mockDeep()) };
}

test('only one moderator can claim a report for forwarding', async () => {
	const { reports, forward, queue } = setup();
	reports.update.mockResolvedValueOnce({ affected: 1, generatedMaps: [], raw: [] }).mockResolvedValueOnce({ affected: 0, generatedMaps: [], raw: [] });
	expect(await Promise.all([forward(), forward()])).toEqual([true, false]);
	expect(reports.update).toHaveBeenCalledWith({ id: 'r', forwarded: false }, { forwarded: true });
	expect(queue.deliver).toHaveBeenCalledTimes(1);
});

test('invalid inbox leaves report untouched and queue failure releases claim', async () => {
	const { reports, forward, queue, target } = setup();
	target.inbox = 'invalid';
	expect(await forward()).toBe(false);
	expect(reports.update).not.toHaveBeenCalled();
	target.inbox = 'https://site.invalid/inbox';
	reports.update.mockResolvedValue({ affected: 1, generatedMaps: [], raw: [] });
	queue.deliver.mockRejectedValueOnce(new Error('offline'));
	await expect(forward()).rejects.toThrow('offline');
	expect(reports.update).toHaveBeenLastCalledWith('r', { forwarded: false });
});
