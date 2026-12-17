/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { misskeyApiGet } from '@/utility/misskey-api.js';

let pending: Promise<entities.HashtagsTrendResponse> | undefined;

// The search form and its sidebar can mount together. Share only the in-flight request.
export function fetchTopicTrends() {
	pending ??= misskeyApiGet('hashtags/trend', {}, AbortSignal.timeout?.(10000)).finally(() => {
		pending = undefined;
	});
	return pending;
}
