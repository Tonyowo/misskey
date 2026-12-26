/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

type Verification = NonNullable<entities.UserLite['verification']>;

// The verification API accepts a single line. Keep readable separators for older clients.
const separator = ' · ';

export function displayVerification(kind: Verification['kind'], description: string): string {
	return kind === 'personal' ? description.split(separator).join('\n') : description;
}

export function encodeVerification(description: string): string {
	return description.split(/\r?\n/u).map(line => line.trim()).filter(Boolean).join(separator);
}
