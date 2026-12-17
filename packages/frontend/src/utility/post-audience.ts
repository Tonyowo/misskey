/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

type Audience = entities.Note['visibility'];
const scopes: Audience[] = ['public', 'home', 'followers', 'specified'];

export function restrictAudience(choice: Audience, ...limits: (Audience | undefined)[]): Audience {
	return scopes[Math.max(scopes.indexOf(choice), ...limits.map(limit => scopes.indexOf(limit ?? 'public')))];
}
