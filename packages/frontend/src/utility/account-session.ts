/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

function sessionKey(value: string | null): string | null {
	if (value == null) return null;
	try {
		const account = JSON.parse(value) as { id?: unknown; token?: unknown };
		if (typeof account.id !== 'string' || typeof account.token !== 'string') return null;
		return account.id + '/' + account.token;
	} catch {
		return null;
	}
}

/** Returns true when the active account identity changed between two snapshots. */
export function accountSessionChanged(previous: string | null, next: string | null): boolean {
	return sessionKey(previous) !== sessionKey(next);
}
