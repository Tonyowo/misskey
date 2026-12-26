/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { inject } from 'vue';
import type { ObjectDirective } from 'vue';
import { DI } from '@/di.js';

// NestedRouterView mounts a fresh page for each search URL. Reveal only the
// matching section before SearchMarker scrolls, then leave toggling to the user.
export function useRevealSearch(): ObjectDirective<HTMLDetailsElement> {
	const windowMarker = inject(DI.inAppSearchMarkerId, null);
	return {
		beforeMount(section) {
			const id = windowMarker?.value ?? window.location.hash.slice(1);
			if (!id) return;
			for (const target of section.querySelectorAll<HTMLElement>('[data-in-app-search-marker-id]')) {
				if (target.dataset.inAppSearchMarkerId === id) {
					section.open = true;
					break;
				}
			}
		},
	};
}
