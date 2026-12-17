/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const seriesScope = ['client', 'community', 'gallery_series'];

export function seriesKey(userId: string, name: string) {
	return userId + ':' + name;
}

export function readSeries(entries: Record<string, unknown>) {
	return Object.entries(entries).flatMap(([key, item]) => {
		if (!item || typeof item !== 'object' || !('userId' in item) || !('series' in item)) return [];
		const { userId, series } = item;
		if (typeof userId !== 'string' || typeof series !== 'string' || !series.trim() || key !== seriesKey(userId, series)) return [];
		return [{ key, userId, series }];
	});
}
