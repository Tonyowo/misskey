/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { GeneratedSearchIndexItem } from 'search-index';

export type SearchIndexItem = {
	id: string;
	parentId?: string;
	path?: string;
	label: string;
	keywords: string[];
	texts: string[];
	icon?: string;
};

export function genSearchIndexes(generated: GeneratedSearchIndexItem[]): SearchIndexItem[] {
	const rootMods = new Map(generated.map(item => [item.id, item]));

	// link inlining here
	for (const item of generated) {
		if (item.inlining) {
			for (const id of item.inlining) {
				const inline = rootMods.get(id);
				if (inline) {
					inline.parentId = item.id;
					inline.path = item.path;
				} else {
					console.log('[Settings Search Index] Failed to inline', id);
				}
			}
		}
	}

	return generated;
}

// A nested marker inherits its destination from the nearest ancestor with a path.
export function filterSearchIndexes(items: SearchIndexItem[], allowed: (item: SearchIndexItem) => boolean): SearchIndexItem[] {
	const byId = new Map(items.map(item => [item.id, item]));
	return items.filter(item => {
		const seen = new Set<string>();
		for (let node: SearchIndexItem | undefined = item; node; node = node.parentId ? byId.get(node.parentId) : undefined) {
			if (!allowed(node) || seen.has(node.id)) return false;
			seen.add(node.id);
			if (!node.parentId) return true;
		}
		return false;
	});
}
