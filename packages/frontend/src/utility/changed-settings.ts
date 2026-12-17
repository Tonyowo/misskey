/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Only send edited scalar preferences. Untouched settings may have changed on another device.
export function changedSettings<T extends Record<string, boolean | string | number | null | undefined>>(saved: T, current: T): Partial<T> {
	const changes: Partial<T> = {};
	for (const key in current) {
		if (current[key] !== saved[key]) changes[key] = current[key];
	}
	return changes;
}
