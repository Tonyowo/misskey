/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

export type Period = entities.AdminCommunityPulseResponse[number];
export function assessment(previous: Period, latest: Period) {
	if (!previous.covered || !latest.covered || previous.version !== latest.version ||
		!previous.impressions || !latest.impressions || previous.reports == null || latest.reports == null) return 'short';
	if (latest.reports * previous.impressions > previous.reports * latest.impressions) return 'warning';
	if ([previous, latest].some(p => p.read == null || p.answered == null || p.activated == null || p.minutes == null)) return 'short';
	return 'ready';
}

export function metric(n: number | null, d?: number | null, scale = 100) {
	if (n == null || (d !== undefined && !d)) return { value: '—', fraction: '', percent: 0 };
	if (d == null) return { value: n.toLocaleString(), fraction: '', percent: 0 };
	return {
		value: (scale * n / d).toFixed(1) + (scale === 100 ? '%' : ''),
		fraction: n + ' / ' + d,
		percent: scale === 100 ? Math.min(100, n * 100 / d) : 0,
	};
}
