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
		if (ranked[i].userId !== ranked[i - 1].userId) continue;
		const next = ranked.findIndex((n, j) => j > i && n.userId !== ranked[i - 1].userId);
		if (next < 0) break;
		ranked.splice(i, 0, ...ranked.splice(next, 1));
	}
	return ranked.map(row => row.id);
}
