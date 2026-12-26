/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, toValue, watch } from 'vue';
import type { MaybeRefOrGetter } from 'vue';
import type { IPaginator } from '@/utility/paginator.js';

type FilteredList = Pick<IPaginator, 'order' | 'initialDirection' | 'initialDate' | 'searchQuery' | 'reload'>;

// MkPaginationControl owns the input state. Never leave a hidden filter on its paginator.
export function useLibraryFilters(list: MaybeRefOrGetter<FilteredList | null>, open = ref(false)) {
	watch(open, visible => {
		const paginator = toValue(list);
		if (visible || !paginator || (paginator.order.value === 'newest' && !paginator.searchQuery.value && paginator.initialDate == null)) return;
		paginator.order.value = 'newest';
		paginator.initialDirection = 'older';
		paginator.initialDate = null;
		paginator.searchQuery.value = '';
		void paginator.reload();
	});
	return open;
}
