/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import type { Period } from '@/utility/community-comparison.js';

let cached: { account: string; until: number; result: Promise<Period[]> } | undefined;

// Both dashboard and review use the same eight-week aggregate. Never persist staff data.
export function loadPulse(fresh = false): Promise<Period[]> {
	if (!$i?.isModerator && !$i?.isAdmin) return Promise.reject(new Error('Staff only'));
	if (!fresh && cached?.account === $i.id && cached.until > Date.now()) return cached.result;
	const result = misskeyApi('admin/community-pulse', {}, undefined, AbortSignal.timeout?.(30000));
	cached = { account: $i.id, until: Date.now() + 30000, result };
	result.catch(() => {
		if (cached?.result === result) cached = undefined;
	});
	return result;
}
