/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

type Work = Pick<entities.GalleryPost, 'id' | 'userId' | 'files' | 'creation'>;
export type Exposure = { key: string; at: number };

export function artKeys(item: Work): string[] {
	return ['post:' + item.id, ...(item.files ?? []).map(file => 'file:' + (file.md5 || file.id))];
}

export function recentArt(history: Exposure[], now: number): Exposure[] {
	return history.filter(row => row.at <= now && now - row.at < 86400000).slice(-256);
}

export function artPicks<T extends Work>(items: T[], seen: string[], interests: string[], notes: readonly entities.Note[], origin: string): T[] {
	const skip = new Set(seen);
	for (const note of notes) {
		for (const source of [note, note.renote]) {
			for (const file of source?.files ?? []) skip.add('file:' + (file.md5 || file.id));
			for (const link of source?.text?.matchAll(/https?:\/\/([^/\s]+)\/gallery\/([a-z0-9]+)/giu) ?? []) {
				if (link[0].startsWith(origin + '/')) skip.add('post:' + link[2]);
			}
		}
	}
	const authors = new Set<string>();
	const affinity = (post: T) => Number([post.creation?.work, post.creation?.character].some(tag => tag && interests.includes(tag.normalize('NFKC').toLowerCase())));
	return [...items].sort((a, b) => affinity(b) - affinity(a)).filter(post => {
		const keys = artKeys(post);
		if (authors.has(post.userId) || keys.some(key => skip.has(key))) return false;
		authors.add(post.userId);
		keys.forEach(key => skip.add(key));
		return true;
	}).slice(0, 3);
}
