/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const dayMs = 86400000;
export const weekMs = 7 * dayMs;
const offset = 8 * 3600000;

export function shanghaiDay(time: number) {
	return new Date(time + offset).toISOString().slice(0, 10);
}

export function monday(time: number) {
	const date = new Date(time + offset);
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - (date.getUTCDay() + 6) % 7) - offset;
}

export function excludedAccounts() {
	return (process.env.WOWCOOL_METRICS_EXCLUDE_IDS ?? '').split(',').map(value => value.trim()).filter(Boolean);
}
