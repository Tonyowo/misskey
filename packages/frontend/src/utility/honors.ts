/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

export function moveAchievement<T extends string>(ids: T[], index: number, step: number) {
	const result = [...ids];
	const next = index + step;
	if (index >= 0 && index < ids.length && next >= 0 && next < ids.length) {
		result.splice(next, 0, ...result.splice(index, 1));
	}
	return result;
}

export function milestones(types: readonly entities.AchievementName[], me: Pick<entities.MeDetailed, 'notesCount' | 'loggedInDays' | 'followersCount' | 'followingCount' | 'achievements'>) {
	const counts = new Map([
		['notes', me.notesCount], ['login', me.loggedInDays],
		['followers', me.followersCount], ['following', me.followingCount],
	]);
	const earned = new Set(me.achievements.map(a => a.name));
	const rows = types.flatMap(name => {
		const match = /^(notes|login|followers|following)(\d+)$/.exec(name);
		if (!match || earned.has(name)) return [];
		const count = counts.get(match[1]);
		const goal = Number(match[2]);
		if (count == null || count >= goal) return [];
		counts.delete(match[1]);
		return [{ name, count, goal }];
	});
	return rows.sort((a, b) => b.count / b.goal - a.count / a.goal);
}
