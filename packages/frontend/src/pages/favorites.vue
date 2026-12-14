<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" style="--MI_SPACER-w: 700px;">
		<div :class="$style.header">
			<span><i class="ti ti-lock" aria-hidden="true"></i> {{ i18n.ts._community.privateSaves }}</span>
			<MkA to="/my/clips"><i class="ti ti-paperclip" aria-hidden="true"></i> {{ i18n.ts._community.collections }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</div>
		<MkPagination :paginator="paginator">
			<template #empty><MkResult type="empty" :text="i18n.ts.noNotes"/></template>

			<template #default="{ items }">
				<MkNote v-for="item in items" :key="item.id" :note="item.note" initiallySaved :class="$style.note"/>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { markRaw } from 'vue';
import MkPagination from '@/components/MkPagination.vue';
import MkNote from '@/components/MkNote.vue';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { Paginator } from '@/utility/paginator.js';

const paginator = markRaw(new Paginator('i/favorites', {
	limit: 10,
}));

useGlobalEvent('favoriteChanged', (noteId, saved) => {
	if (saved) {
		void paginator.reload();
	} else {
		const item = paginator.items.value.find(favorite => favorite.note.id === noteId);
		if (item) paginator.removeItem(item.id);
	}
});

definePage(() => ({
	title: i18n.ts.favorites,
	icon: 'ti ti-star',
}));
</script>

<style lang="scss" module>
.header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
	padding: 0 4px;
	font-size: .95em;

	a {
		color: var(--MI_THEME-accent);
	}
}

.note {
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
}
</style>
