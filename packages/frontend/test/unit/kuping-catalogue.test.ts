/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { catalogueCategories, starterCategories, workCategories } from '@/utility/interest-directory.js';

test('Kuping shows four ordered media categories without changing community interests', () => {
	const rows = starterCategories();
	const ids = catalogueCategories(rows).map(row => row.id);
	expect(ids).toEqual(['film', 'tv', 'anime', 'game']);
	expect(rows.some(row => row.id === 'screen')).toBe(true);
	expect(workCategories.bangumi).toEqual(['anime']);
	expect(workCategories.neodb).toEqual(ids);
	expect(catalogueCategories(rows.map(row => ({ ...row, hidden: row.id === 'tv' }))).map(row => row.id))
		.toEqual(['film', 'anime', 'game']);
});
