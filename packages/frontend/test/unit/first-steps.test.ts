/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it } from 'vitest';
import { isSetupEntry, normalizeSigninIdentifier, signupIssue } from '@/utility/first-steps.js';

describe('first visit', () => {
	it('defers setup until browsing', () => {
		for (const path of ['/', '/explore', '/timeline']) expect(isSetupEntry(path)).toBe(true);
		for (const path of ['/notes/1', '/settings', '/reset-password', '/gallery/1', '/chat']) expect(isSetupEntry(path)).toBe(false);
	});

	it('accepts pasted local handles without rewriting email addresses or remote handles', () => {
		expect(normalizeSigninIdentifier(' @A_b12 ')).toBe('A_b12');
		expect(normalizeSigninIdentifier(' a+b@example.org ')).toBe('a+b@example.org');
		expect(normalizeSigninIdentifier('@a@example.org')).toBe('@a@example.org');
	});

	it('keeps retry advice specific to the registration failure', () => {
		expect(signupIssue(undefined, true)).toBe('network');
		expect(signupIssue(429, true)).toBe('limit');
		expect(signupIssue(400, true)).toBe('invalid');
		expect(signupIssue(400, false)).toBe('signupError');
		expect(signupIssue(500, true)).toBe('signupError');
	});
});
