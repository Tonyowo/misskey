/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { parse } from 'mfm-js';

export const topicLimit = 100;

// Use the same tag boundaries as the composer. Chinese input often surrounds the tag with #.
export function topicName(input: string): string | null {
	const tag = input.trim().replace(/^[#＃]/u, '').replace(/[#＃]$/u, '').trim().normalize('NFKC').toLowerCase();
	if (!tag || [...tag].length > 128 || tag.includes('\0')) return null;
	const nodes = parse('#' + tag);
	return nodes.length === 1 && nodes[0].type === 'hashtag' && nodes[0].props.hashtag === tag ? tag : null;
}

export function topicNames(values: unknown[]): string[] {
	const result = new Set<string>();
	for (const value of values) {
		const tag = typeof value === 'string' ? topicName(value) : null;
		if (tag) result.add(tag);
	}
	return [...result];
}

export function topicPath(tag: string) {
	return '/tags/' + encodeURIComponent(tag);
}

export function topicQuery(tags: readonly string[]) {
	return tags.map(tag => [tag]);
}
