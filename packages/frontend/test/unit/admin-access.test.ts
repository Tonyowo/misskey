/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { filterSearchIndexes } from '@/utility/inapp-search.js';
import { canOpenPanel, showPanelEntry } from '@/utility/admin-access.js';

describe('control panel navigation for staff', () => {
	test.each([
		'settings', 'moderation', 'email-settings', 'security', 'branding', 'database', 'modlog',
		'performance', 'object-storage', 'storage', 'external-services', 'team', 'verification',
		'interests', 'work-links', 'work-scores', 'roles/new',
		'job-queue', 'federation-job-queue', 'system-webhook', 'relays', 'abuse-report-notification-recipient', 'ads', 'system-webhook/new', 'job-queue/123', 'roles/123/edit',
	])('limits %s to administrators including search deep links', section => {
		const path = '/admin/' + section + '?q=test#options';
		expect(canOpenPanel(path, false)).toBe(false);
		expect(canOpenPanel(path, true)).toBe(true);
	});
	test.each(['abuses', 'files', 'announcements', 'users', 'roles', 'roles/123', 'community-pulse', 'overview'])('keeps %s for moderators', section => {
		expect(canOpenPanel('/admin/' + section, false)).toBe(true);
	});
});

test('search excludes descendants of unavailable settings', () => {
	const fields = { label: '', keywords: [], texts: [] };
	const items = [
		{ ...fields, id: 'nested', parentId: 'general' },
		{ ...fields, id: 'general', parentId: 'settings' },
		{ ...fields, id: 'settings', path: '/admin/settings' },
		{ ...fields, id: 'files', path: '/admin/files' },
	];
	expect(filterSearchIndexes(items, item => !item.path || canOpenPanel(item.path, false))).toEqual([items[3]]);
});

test.each(['ads', 'relays', 'emojis2'])('keeps %s addressable without a second navigation entry', section => {
	const path = '/admin/' + section + '?q=test#options';
	expect(showPanelEntry(path, true)).toBe(false);
	expect(canOpenPanel(path, true)).toBe(true);
});

test.each([true, false])('hides role shortcuts and search descendants but preserves routes (admin=%s)', admin => {
	const fields = { label: '', keywords: [], texts: [] };
	const items = [
		{ ...fields, id: 'roles', path: '/admin/roles' },
		{ ...fields, id: 'child', parentId: 'roles' },
		{ ...fields, id: 'grant', path: '/admin/roles/123?section=users' },
		{ ...fields, id: 'edit', path: '/admin/roles/123/edit#settings' },
		{ ...fields, id: 'new', path: '/admin/roles/new' },
		{ ...fields, id: 'users', path: '/admin/users' },
		{ ...fields, id: 'verification', path: '/admin/verification' },
		{ ...fields, id: 'team', path: '/admin/team' },
	];
	expect(filterSearchIndexes(items, item => !item.path || showPanelEntry(item.path, admin))).toEqual(admin ? items.slice(5) : [items[5]]);
	expect(canOpenPanel('/admin/roles/123', admin)).toBe(true);
	expect(canOpenPanel('/admin/roles/123/edit', admin)).toBe(admin);
});

test.each(['future-tool', 'roles/123/delete', 'users/settings', 'federation'])('does not grant implicit moderator access to %s', section => {
	expect(canOpenPanel('/admin/' + section, false)).toBe(false);
});

test.each(['', 'appeals', 'chat-rooms', 'emojis', 'avatar-decorations', 'invites'])('keeps the staff route %s available', section => {
	expect(showPanelEntry('/admin/' + section, false)).toBe(true);
});
