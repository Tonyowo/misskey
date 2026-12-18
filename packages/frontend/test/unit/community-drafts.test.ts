/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import type { entities } from 'misskey-js';
import type { StoredDrafts } from '@/utility/community-drafts.js';
import { getDeviceDrafts, isRestorableDraft } from '@/utility/community-drafts.js';
import { excludedNotificationTypes } from '@/utility/notification-categories.js';

const draft: StoredDrafts[string] = {
	updatedAt: '2026-12-01T00:00:00Z',
	data: {
		text: 'draft', useCw: false, cw: null, localOnly: false, visibility: 'public', files: [],
		poll: null, quoteId: null, reactionAcceptance: null, scheduledAt: null,
	},
};

describe('device drafts', () => {
	test('keeps quick and full drafts separate and scoped to their owner', () => {
		const rows = getDeviceDrafts({
			'quick:a': draft, 'note:a': draft, 'quick:b': draft, 'quick:extra:a': draft,
		}, 'a');
		expect(rows.map(row => row.key)).toEqual(['quick:a', 'note:a']);
	});

	test('lists only the current account’s work essays and conceals spoiler previews', () => {
		const rows = getDeviceDrafts({
			'essay:work:a': { ...draft, data: { ...draft.data, useCw: true } },
			'essay:work:b': draft,
		}, 'a');
		expect(rows.map(x => [x.key, x.preview])).toEqual([['essay:work:a', null]]);
	});

	test('isolates accounts and ignores unattributed edit drafts', () => {
		const drafts = getDeviceDrafts({
			'note:b': draft, 'reply:123:b': draft, 'edit:123': draft, 'edit:124': { ...draft, ownerId: 'b' },
			'note:a': draft, 'cloud:5:b': draft, 'edit:125': { ...draft, ownerId: 'a' },
		}, 'a');
		expect(drafts.map(x => x.key)).toEqual(['note:a', 'edit:125']);
	});

	test('keeps drafts for different topics separate, including hashtag-only drafts', () => {
		const drafts = getDeviceDrafts({
			'topic:abc:a': draft,
			'topic:xyz:a': { ...draft, data: { ...draft.data, text: '', hashtags: 'xyz' } },
			'topic:abc:b': draft,
			'note:a': draft,
		}, 'a');
		expect(drafts.map(x => x.key)).toEqual(['topic:abc:a', 'topic:xyz:a', 'note:a']);
	});

	test('rejects incomplete targets instead of turning replies into standalone posts', () => {
		expect(getDeviceDrafts({ 'reply:a': draft, 'renote:a': draft, 'note:b:a': draft, 'cloud:a': draft }, 'a')).toEqual([]);
	});

	test('retains channel, quote and reply targets and sorts by latest change', () => {
		const drafts = getDeviceDrafts({
			'channel:roomrenote:456:a': draft,
			'channel:roomreply:123:a': { ...draft, updatedAt: '2026-12-02T00:00:00Z' },
			'channel:roomnote:a': draft,
		}, 'a');
		expect(drafts.map(x => x.channelId)).toEqual(['room', 'room', 'room']);
		expect(drafts[0].replyId).toBe('123');
		expect(drafts[1].renoteId).toBe('456');
	});

	test('does not preview hidden content, private messages or blank drafts', () => {
		const drafts = getDeviceDrafts({
			'note:a': { ...draft, data: { ...draft.data, text: '   ' } },
			'reply:1:a': { ...draft, data: { ...draft.data, visibility: 'specified' } },
			'reply:2:a': { ...draft, data: { ...draft.data, useCw: true } },
			'reply:3:a': { ...draft, data: { ...draft.data, text: '$[replyVisible secret]' } },
		}, 'a');
		expect(drafts.map(x => x.preview)).toEqual([null, null, null]);
	});

	test('only previews topics and thumbnails for visible drafts with safe images', () => {
		const image = { type: 'image/png', isSensitive: false } as entities.DriveFile;
		const preview = (change: Partial<StoredDrafts[string]['data']>) => getDeviceDrafts({
			'note:a': { ...draft, data: { ...draft.data, files: [image], hashtags: '#插画', ...change } },
		}, 'a')[0];
		expect(preview({}).cover).toBe(image);
		expect(preview({ files: [{ ...image, isSensitive: true }] }).cover).toBeUndefined();
		for (const change of [{ useCw: true }, { visibility: 'specified' as const }, { text: '$[replyVisible hidden]' }]) {
			expect(preview(change).cover).toBeUndefined();
			expect(preview(change).hashtags).toBeUndefined();
		}
	});

	test('refuses to detach a cloud draft from its original context', () => {
		const cloud = { userId: 'a' } as entities.NoteDraft;
		expect(isRestorableDraft(cloud, 'a')).toBe(true);
		expect(isRestorableDraft(cloud, 'b')).toBe(false);
		expect(isRestorableDraft({ ...cloud, replyId: 'missing' }, 'a')).toBe(false);
		expect(isRestorableDraft({ ...cloud, channelId: 'missing' }, 'a')).toBe(false);
		expect(isRestorableDraft({ ...cloud, isActuallyScheduled: true }, 'a')).toBe(false);
	});
});

describe('notification filters', () => {
	test('keeps social activity separate from system notifications', () => {
		expect(excludedNotificationTypes('all')).toBeNull();
		for (const [tab, type] of [['comments', 'reply'], ['mentions', 'mention'], ['likes', 'reaction'], ['reposts', 'quote'], ['reposts', 'renote']]) {
			expect(excludedNotificationTypes(tab)).not.toContain(type);
			expect(excludedNotificationTypes('system')).toContain(type);
		}
		expect(excludedNotificationTypes('system')).toContain('follow');
		expect(excludedNotificationTypes('followers')).not.toContain('follow');
	});
});
