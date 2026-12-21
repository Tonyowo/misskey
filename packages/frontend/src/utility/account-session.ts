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

/** Recheck the active tab identity before a write, including after awaiting a dialog. */
export function matchesSession(account: { id: string; token: string }, read: () => unknown): boolean {
	try {
		const current = read();
		return current != null && typeof current === 'object' &&
			'id' in current && current.id === account.id &&
			'token' in current && current.token === account.token && !!account.token;
	} catch {
		return false;
	}
}
