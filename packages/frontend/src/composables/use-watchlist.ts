/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, ref, shallowRef, watch } from 'vue';
import type { Ref } from 'vue';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { aheadOfProgress, readProgress } from '@/utility/watchlist.js';
import type { Progress } from '@/utility/watchlist.js';

const scope = ['client', 'community', 'watchlist'];
export const watchlist = shallowRef<Map<string, Progress> | null>(null);
export const watchFailed = ref(false);
export const savingProgress = ref(false);
export const progressLoading = ref(false);

export async function refreshProgress() {
	if (!$i || progressLoading.value || savingProgress.value) return;
	progressLoading.value = true;
	try {
		watchlist.value = readProgress(await misskeyApi<Record<string, unknown>>('i/registry/get-all', { scope }, undefined, AbortSignal.timeout(15000)));
		watchFailed.value = false;
	} catch {
		watchFailed.value = true;
	} finally {
		progressLoading.value = false;
	}
}

export async function saveProgress(key: string, value: Progress | null) {
	if (!$i || savingProgress.value || !watchlist.value || progressLoading.value) return;
	savingProgress.value = true;
	try {
		const next = new Map(watchlist.value);
		if (value) {
			await misskeyApi('i/registry/set', { scope, key, value }, undefined, AbortSignal.timeout(15000));
			next.set(key, value);
		} else {
			await misskeyApi('i/registry/remove', { scope, key }, undefined, AbortSignal.timeout(15000));
			next.delete(key);
		}
		watchlist.value = next;
	} catch {
		watchFailed.value = true;
	} finally {
		savingProgress.value = false;
	}
}

export function useEpisodeWarning(tags: () => string[] | undefined, revealed: Ref<boolean>) {
	const warning = computed(() => {
		const values = tags();
		if (!$i || !values?.some(tag => tag.includes('_ep'))) return false;
		if (!watchlist.value && !watchFailed.value) void refreshProgress();
		return aheadOfProgress(values, watchlist.value);
	});
	watch(warning, () => { revealed.value = false; }, { flush: 'sync' });
	return warning;
}
