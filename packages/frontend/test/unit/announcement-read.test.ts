/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, expect, test, vi } from 'vitest';
import type { entities } from 'misskey-js';
import { acknowledgeAnnouncement, noticePlacement, pendingAnnouncementReads } from '@/utility/announcement-read.js';

const { user, request, confirm, toast } = vi.hoisted(() => ({
	user: { id: 'viewer', unreadAnnouncements: [{ id: 'a' }, { id: 'b' }], hasUnreadAnnouncement: true },
	request: vi.fn(), confirm: vi.fn(), toast: vi.fn(),
}));
vi.mock('@/i.js', () => ({ $i: user }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: (data: Partial<typeof user>) => Object.assign(user, data) }));
vi.mock('@/os.js', () => ({ confirm, toast }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: request }));

const a = { id: 'a', title: '活动' } as entities.Announcement;
beforeEach(() => {
	vi.clearAllMocks();
	user.unreadAnnouncements = [{ id: 'a' }, { id: 'b' }];
	user.hasUnreadAnnouncement = true;
});

test('a failed read can be retried, and only the last successful read clears the badge', async () => {
	request.mockRejectedValueOnce(new Error('offline'));
	expect(await acknowledgeAnnouncement(a)).toBe(false);
	expect(user.unreadAnnouncements).toHaveLength(2);
	expect(toast).toHaveBeenCalledOnce();
	expect(await acknowledgeAnnouncement(a)).toBe(true);
	expect(user.hasUnreadAnnouncement).toBe(true);
	expect(user.unreadAnnouncements).toEqual([{ id: 'b' }]);
	expect(await acknowledgeAnnouncement({ ...a, id: 'b' })).toBe(true);
	expect(user.hasUnreadAnnouncement).toBe(false);
});

test('while confirming, duplicate taps cannot submit or open a second dialog', async () => {
	confirm.mockResolvedValueOnce({ canceled: true });
	const target = { ...a, needConfirmationToRead: true };
	const first = acknowledgeAnnouncement(target);
	expect(pendingAnnouncementReads.has(a.id)).toBe(true);
	expect(await acknowledgeAnnouncement(target)).toBe(false);
	expect(await first).toBe(false);
	expect(confirm).toHaveBeenCalledOnce();
	expect(request).not.toHaveBeenCalled();
	expect(pendingAnnouncementReads.size).toBe(0);
});

test('a newly received announcement survives an in-flight acknowledgement', async () => {
	const result = acknowledgeAnnouncement(a);
	user.unreadAnnouncements.push({ id: 'c' });
	expect(await acknowledgeAnnouncement(a)).toBe(false);
	expect(await result).toBe(true);
	expect(request).toHaveBeenCalledOnce();
	expect(user.unreadAnnouncements).toEqual([{ id: 'b' }, { id: 'c' }]);
});

test('ordinary notices stay on home, urgent banners remain global and other surfaces keep their own notices', () => {
	const notice = { ...a, id: 'home', display: 'banner' as const };
	expect(noticePlacement(notice)).toBe('home');
	expect(noticePlacement({ ...notice, icon: 'error' })).toBe('global');
	expect(noticePlacement({ ...notice, icon: 'warning' })).toBe('global');
	expect(noticePlacement({ ...notice, display: 'dialog' })).toBeNull();
	expect(noticePlacement({ ...notice, silence: true })).toBeNull();
	expect(noticePlacement({ ...notice, isRead: true })).toBeNull();
	expect(noticePlacement({ ...notice, title: '【活动】摄影' })).toBeNull();
	expect(noticePlacement({ ...notice, title: '【活动】摄影', forYou: true })).toBe('home');
});
