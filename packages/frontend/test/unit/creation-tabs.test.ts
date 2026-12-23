/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { creationSection, creationTabs } from '@/utility/creation-tabs.js';

describe('creation lists', () => {
	for (const kind of ['pages', 'gallery', 'play'] as const) {
		test(kind + ' restricts personal links to signed in users', () => {
			const publicTabs = creationTabs(kind, false);
			for (const section of ['my', 'liked', 'series', 'saved', 'unknown']) {
				expect(creationSection(publicTabs, section)).toBe(publicTabs[0]);
			}
			const tabs = creationTabs(kind, true);
			expect(tabs.slice(1, 3)).toEqual(['my', 'liked']);
			expect(creationSection(tabs, 'my')).toBe('my');
			expect(creationSection(tabs, 'liked')).toBe('liked');
			expect(tabs.includes('saved')).toBe(kind === 'gallery');
			expect(tabs.includes('series')).toBe(kind === 'gallery');
			expect(publicTabs.includes('search')).toBe(kind === 'play');
		});
	}
});
