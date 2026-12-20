/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { accountSessionChanged } from '@/utility/account-session.js';

const account = (id: string, token: string) => JSON.stringify({ id, token, username: id });

test('keeps the session stable when account metadata changes', () => {
	expect(accountSessionChanged(account('one', 'token'), account('one', 'token'))).toBe(false);
	expect(accountSessionChanged(account('one', 'token'), JSON.stringify({ id: 'one', token: 'token', notesCount: 12 }))).toBe(false);
});

test('detects account switches and sign-in state changes', () => {
	expect(accountSessionChanged(account('one', 'token'), account('two', 'token'))).toBe(true);
	expect(accountSessionChanged(account('one', 'token'), null)).toBe(true);
	expect(accountSessionChanged(null, account('one', 'token'))).toBe(true);
});

test('treats malformed snapshots as an unavailable session', () => {
	expect(accountSessionChanged('{bad json', null)).toBe(false);
	expect(accountSessionChanged('{bad json', account('one', 'token'))).toBe(true);
});
