/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export function isSetupEntry(path: string): boolean {
	return ['/', '/explore', '/timeline'].includes(path);
}

export function normalizeSigninIdentifier(input: string): string {
	const value = input.trim();
	return /^@[a-zA-Z0-9_]{1,20}$/.test(value) ? value.slice(1) : value;
}

export function signupIssue(status: number | undefined, inviteOnly: boolean) {
	if (status == null) return 'network';
	if (status === 429) return 'limit';
	if (status === 400 && inviteOnly) return 'invalid';
	return 'signupError';
}
