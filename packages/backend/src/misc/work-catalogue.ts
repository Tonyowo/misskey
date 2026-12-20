/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Public catalogue only. Historical records and community interests stay intact.
export const catalogueIds = ['film', 'tv', 'anime', 'game'] as const;
export const catalogueSql = '(' + catalogueIds.map(id => "'" + id + "'").join(', ') + ')';
export const inCatalogue = (id: string) => catalogueIds.some(category => category === id);

// Subgenres such as domestic animation belong to their parent. Film and TV
// take precedence over the shared community interest "screen".
export function catalogueCategory(alias: 'w' | 'work') {
	return `(CASE WHEN ${alias}.category IN ${catalogueSql} THEN ${alias}.category WHEN ${alias}.parent IN ${catalogueSql} THEN ${alias}.parent END)`;
}
