/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type Progress = { watched: number; protect: boolean };

export function episodeTag(work: string, episode: number) {
	return work + '_ep' + episode;
}

export function parseEpisode(tag: string) {
	const match = /^(.+)_ep([1-9][0-9]{0,3})$/u.exec(tag);
	return match ? { work: match[1], number: Number(match[2]) } : null;
}

export function readProgress(items: Record<string, unknown>) {
	const result = new Map<string, Progress>();
	for (const [tag, item] of Object.entries(items)) {
		if (!item || typeof item !== 'object' || !('watched' in item) || typeof item.watched !== 'number' ||
			!Number.isInteger(item.watched) || item.watched < 0 || item.watched > 9999 || !tag || tag.length > 256 || tag !== tag.trim().normalize('NFKC').toLowerCase()) continue;
		result.set(tag, { watched: item.watched, protect: !('protect' in item) || item.protect !== false });
	}
	return result;
}

export function aheadOfProgress(tags: string[], list: Map<string, Progress> | null) {
	return tags.some(tag => {
		const episode = parseEpisode(tag);
		if (!episode) return false;
		const progress = list?.get(episode.work);
		return !list || !!progress && progress.protect && episode.number > progress.watched;
	});
}
