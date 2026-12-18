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

type EpisodeWork = {
	category: string;
	total: number;
	episodes: number;
	nextEpisodeDate: string;
	releaseDate: string;
	schedule: { n: number; day: string }[];
	episodeGuide?: { n: number; day: string; title: string }[];
};

export function episodeCount(work: EpisodeWork) {
	if (!['anime', 'tv'].includes(work.category)) return work.episodes;
	if (work.total === 1 && !work.episodes) return 0;
	const last = Math.max(0, ...(work.episodeGuide ?? work.schedule).map(ep => ep.n));
	// A missing season length is not a reason to hide dated episodes.
	return Math.min(9999, Math.max(work.episodes, work.total || Math.max(last, work.nextEpisodeDate ? work.episodes + 1 : 0)));
}

export function episodeInfo(work: EpisodeWork, n: number, today: string) {
	const entry = work.episodeGuide?.find(ep => ep.n === n);
	const confirmed = n <= work.episodes;
	const manual = n === work.episodes + 1 ? work.nextEpisodeDate : '';
	const day = manual || entry?.day || work.schedule.find(ep => ep.n === n)?.day || '';
	const future = !confirmed && (work.releaseDate > today || work.nextEpisodeDate > today ||
		(work.episodeGuide ?? work.schedule).some(ep => ep.n > work.episodes && ep.n <= n && ep.day > today));
	const state = confirmed ? 'episodeConfirmed' : future ? 'episodeFuture' : day && day < today ? 'episodePast' : day ? 'episodeFuture' : 'episodeUnknown';
	return { day, title: entry?.title ?? '', state, canMark: !future } as const;
}
