/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onDeactivated, onMounted, ref } from 'vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { topicLimit, topicNames } from '@/utility/community-topics.js';

const scope = ['client', 'community', 'topics'];

export function useTopicSubscriptions() {
	const topics = ref<string[]>([]);
	const loading = ref(!!$i);
	const failed = ref(false);
	const saving = ref(false);
	let active = false;
	let revision = 0;

	async function refresh() {
		if (!$i || saving.value) return;
		const current = ++revision;
		loading.value = true;
		failed.value = false;
		try {
			const items = await misskeyApi<Record<string, unknown>>('i/registry/get-all', { scope });
			if (current !== revision) return;
			topics.value = topicNames(Object.values(items));
		} catch {
			if (current === revision) failed.value = true;
		} finally {
			if (current === revision) loading.value = false;
		}
	}

	async function toggle(tag: string) {
		if (!$i || loading.value || saving.value || failed.value) return;
		const followed = topics.value.includes(tag);
		if (!followed && topics.value.length >= topicLimit) {
			return os.alert({ type: 'info', text: i18n.tsx._community.topicLimit({ count: topicLimit }) });
		}
		saving.value = true;
		try {
			// A separate key per topic keeps independent changes on other devices intact.
			const key = 'tag:' + tag;
			if (followed) {
				await misskeyApi('i/registry/remove', { scope, key });
				topics.value = topics.value.filter(t => t !== tag);
			} else {
				await misskeyApi('i/registry/set', { scope, key, value: tag });
				topics.value = [tag, ...topics.value];
			}
		} catch {
			failed.value = true;
		} finally {
			saving.value = false;
		}
	}

	function activate() {
		if (!active) void refresh();
		active = true;
	}

	onMounted(activate);
	onActivated(activate);
	onDeactivated(() => { active = false; });
	return { topics, loading, failed, saving, refresh, toggle };
}
