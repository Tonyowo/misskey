/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, watch } from 'vue';
import type { IPaginator } from '@/utility/paginator.js';

// MkPaginationControl owns the input state. Never leave a hidden filter on its paginator.
export function useLibraryFilters(paginator: Pick<IPaginator, 'order' | 'initialDirection' | 'initialDate' | 'searchQuery' | 'reload'>) {
	const open = ref(false);
	watch(open, visible => {
		if (visible || (paginator.order.value === 'newest' && !paginator.searchQuery.value && paginator.initialDate == null)) return;
		paginator.order.value = 'newest';
		paginator.initialDirection = 'older';
		paginator.initialDate = null;
		paginator.searchQuery.value = '';
		void paginator.reload();
	});
	return open;
}
