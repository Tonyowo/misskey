/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed } from 'vue';
import type { CreationKind } from '@/utility/creation-tabs.js';
import { creationSection, creationTabs } from '@/utility/creation-tabs.js';
import { useRouter } from '@/router.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';

export function useCreationTabs(kind: CreationKind, initialTab: () => string | undefined) {
	const router = useRouter();
	const path = `/${kind}` as const;
	const keys = creationTabs(kind, Boolean($i));
	const labels = i18n.ts._creationHub;
	const titles = { ...labels, saved: i18n.ts.favorites, search: i18n.ts.search, my: labels.mine, recent: i18n.ts.all };
	const headerTabs = keys.map(key => ({
		key,
		title: titles[key],
	}));
	const tab = computed({
		get: () => creationSection(keys, initialTab()),
		set: (key: string) => {
			if (router.currentRoute.value.path === path) router.replace(path, { hash: key === keys[0] ? undefined : key });
		},
	});
	return { tab, headerTabs, labels };
}
