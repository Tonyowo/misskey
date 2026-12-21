/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Search syntax only. Never use the simplified title as a merge key or sync keyword.
export function workQuery(input: string) {
	const raw = input.normalize('NFKC').trim().toLowerCase();
	// Digits inside title brackets belong to the title, not the release date.
	const dated = /^(.+?)\s*\(((?:18|19|20)\d{2})\)$/u.exec(raw) ?? /^(.+?)\s+((?:18|19|20)\d{2})$/u.exec(raw);
	const term = dated?.[1].trim() || raw;
	const title = term.replace(/^《([^《》]+)》$/u, '$1').trim() || term;
	const year = dated ? Number(dated[2]) : 0;
	// Split only internal separators. Keep punctuation like C++, literal % and _ intact.
	const tokens = [...new Set(title.replace(/([\p{L}\p{N}])\s*[:·・•]\s*(?=[\p{L}\p{N}])/gu, '$1 ').split(/\s+/u))];
	return { raw, title, year, words: tokens.length <= 6 ? tokens : [title] };
}
