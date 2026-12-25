/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export function popularOrder(rows: { id: string; userId: string; points: number }[], age: (id: string) => number, hours: number) {
	const ranked = rows.map(({ id, userId, points }) => ({ id, userId, hoursOld: age(id), points }))
		.filter(row => row.hoursOld >= 0 && row.hoursOld < hours && row.points > 0)
		.map(row => ({ id: row.id, userId: row.userId, score: row.points / (1 + 3 * row.hoursOld / hours) }))
		.sort((a, b) => b.score - a.score || (a.id > b.id ? -1 : 1))
		.slice(0, 500);

	// Mix authors before applying the cursor so a page boundary cannot repeat a post.
	for (let i = 1; i < ranked.length; i++) {
		const recent = [ranked[i - 1].userId, ranked[i - 2]?.userId];
		if (!recent.includes(ranked[i].userId)) continue;
		let next = ranked.findIndex((n, j) => j > i && !recent.includes(n.userId));
		if (next < 0 && ranked[i].userId === recent[0]) next = ranked.findIndex((n, j) => j > i && n.userId !== recent[0]);
		if (next < 0) continue;
		ranked.splice(i, 0, ...ranked.splice(next, 1));
	}
	return ranked.map(row => row.id);
}

// Give sustained activity some weight, without rewarding unlimited posting.
// Multi-author discussions always lead. Rotate single-author tags by source.
export function hotTopics<T extends { tag: string; authors: number; posts: number; latest: number }>(rows: T[], soleAuthor: (tag: string) => string) {
	const rounds = new Map<string, number>();
	return [...rows].sort((a, b) => b.authors - a.authors ||
		Math.min(b.posts, b.authors * 3) - Math.min(a.posts, a.authors * 3) || b.latest - a.latest)
		.map(row => {
			if (row.authors > 1) return { row, round: 0 };
			const author = soleAuthor(row.tag);
			const round = (rounds.get(author) ?? 0) + 1;
			rounds.set(author, round);
			return { row, round };
		})
		.sort((a, b) => a.round - b.round).map(item => item.row);
}

type DiscoveryCandidate = {
	id: string; userId: string; first: boolean; text: string | null;
	media: boolean; poll: boolean; interactions: number; affinity?: number;
};

// These are signals for discovery only. Never award hot-chart points.
export function discussionOrder(rows: DiscoveryCandidate[], ageHours: (id: string) => number) {
	const scores = rows.map(row => {
		const body = (row.text ?? '').replace(/(?:https?:\/\/|[#@＃])\S+|\s/giu, '');
		const length = [...body].length;
		const discussion = row.poll || /[?？]/u.test(body);
		const age = ageHours(row.id);
		// Short observations can start conversations too. Ignore handles, links and padding.
		const letters = body.toLowerCase().match(/\p{L}/gu) ?? [];
		const observation = letters.length >= 8 && new Set(letters).size >= 7 &&
			!/(?:https?:\/\/|www\.|[@＠]|:[\w-]+:|(.{2,8})\1\1)/iu.test(row.text ?? '');
		const enough = observation || length >= 32 || (length >= 8 && (row.media || discussion || row.first));
		if (!enough || new Set(body).size < 5 || row.interactions > 3 || age < 0 || age >= 168) return null;
		const waiting = row.interactions === 0 && age >= 2 ? 0.75 : 0;
		const quality = waiting + Math.min(length / 40, 2) + Number(row.media) + 2 * Number(discussion) + 3 * Number(row.first);
		return { ...row, score: (quality + 1 / (1 + row.interactions)) * (1 + (row.affinity ?? 0)) / (1 + age / 72) };
	}).filter(row => row != null).sort((a, b) => b.score - a.score || b.id.localeCompare(a.id));
	const authors = new Set<string>();
	return scores.filter(row => {
		if (authors.has(row.userId)) return false;
		authors.add(row.userId);
		return true;
	}).map(row => row.id);
}
