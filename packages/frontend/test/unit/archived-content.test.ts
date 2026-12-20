/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { isArchived, missingNoteLabel, remoteSource } from '@/utility/archived-content.js';

vi.mock('@/i18n.js', () => ({
	i18n: { ts: { deletedNote: 'deleted', _communityViewing: { sourcePrivate: 'private', sourceUnavailable: 'unknown' } } },
}));

test('only external authors become read-only when federation is off', () => {
	expect(isArchived('example.org', 'none')).toBe(true);
	expect(isArchived('example.org', 'none', true)).toBe(false);
	expect(isArchived(null, 'none')).toBe(false);
	expect(isArchived('example.org', 'all')).toBe(false);
	expect(isArchived('example.org', 'specified')).toBe(false);
});

test('missing references are not reported as confirmed deletions', () => {
	expect(missingNoteLabel(null)).toBe('unknown');
	expect(missingNoteLabel({})).toBe('unknown');
	expect(missingNoteLabel({ isHidden: true })).toBe('private');
	expect(missingNoteLabel({ deletedAt: '2026-12-01' })).toBe('deleted');
});

test('archive links require a web URL without embedded credentials', () => {
	expect(remoteSource('https://example.org/p/1')).toBe('https://example.org/p/1');
	for (const url of [null, '', '/x', 'javascript:void(0)', 'https://user@example.org/']) {
		expect(remoteSource(url)).toBeNull();
	}
});
