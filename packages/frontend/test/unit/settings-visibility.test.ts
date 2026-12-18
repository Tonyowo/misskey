/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { visibleSettings } from '@/utility/settings-visibility.js';

test('technical sections and their children follow developer mode without hiding the switch', () => {
	const common = { label: '', texts: [], keywords: [] };
	const entries = [
		{ ...common, id: 'advanced', path: '/settings/other' },
		{ ...common, id: 'flags', parentId: 'advanced', keywords: ['technical-only'] },
		{ ...common, id: 'experiment', parentId: 'flags' },
		{ ...common, id: 'developer', parentId: 'advanced' },
		{ ...common, id: 'close', parentId: 'advanced' },
	];
	expect(visibleSettings(entries, false, true).map(item => item.id)).toEqual(['advanced', 'developer', 'close']);
	expect(visibleSettings(entries, true, true)).toEqual(entries);
});

test('the sidebar button option is searchable only in the classic layout', () => {
	const items = [{ id: 'sidebar', label: '', keywords: ['classic-sidebar'], texts: [] }];
	expect(visibleSettings(items, true, true)).toEqual([]);
	expect(visibleSettings(items, false, false)).toEqual(items);
});
