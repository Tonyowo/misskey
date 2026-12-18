/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { host } from '@@/js/config.js';

// Never reinterpret an explicitly remote account as a local namesake.
export function isLocalLookup(input: string): boolean {
	if (input.startsWith('https://')) {
		if (!URL.canParse(input)) return false;
		const target = new URL(input);
		return !target.username && !target.password && target.host === host;
	}
	const [username, domain, ...rest] = input.replace(/^(?:acct:)?@?/, '').split('@');
	return /^[a-zA-Z0-9_]+$/.test(username) && !rest.length && (!domain || domain.toLowerCase() === host);
}
