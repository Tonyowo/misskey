/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { catalogueCategories, discussionWorks, starterCategories, unrankedSuggestions, workCategories } from '@/utility/interest-directory.js';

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

test('discussion posters skip the active work, other post tags, hidden categories and missing covers', () => {
	const anime = starterCategories().find(row => row.id === 'anime')!;
	const works = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(tag => ({
		tag, title: tag, cover: tag === 'c' ? '' : 'cover', characters: [], description: '', featured: false, episodes: 1,
	}));
	const row = { ...anime, works };
	expect(discussionWorks([row], ['a', 'b']).map(work => work.tag)).toEqual(['d', 'e', 'f']);
	expect(discussionWorks([{ ...row, hidden: true }], ['a'])).toEqual([]);
	expect(discussionWorks([row], [])).toEqual([]);
});

test('empty boards suggest distinct works even without daily picks', () => {
	const works = Array.from('abcdef', id => ({ id }));
	expect(unrankedSuggestions([], undefined, [], works)).toEqual(works.slice(0, 5));
	expect(unrankedSuggestions([works[2]], works, works)).toEqual([works[2], works[0], works[1], works[3], works[4]]);
	expect(unrankedSuggestions(undefined, [])).toEqual([]);
});
