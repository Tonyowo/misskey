<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkPagination v-slot="{items}" :paginator="paginator" :withControl="withControl">
	<div :class="$style.stream">
		<MkNoteMediaGrid v-for="note in items" :key="note.id" :note="note" square/>
	</div>
</MkPagination>
</template>

<script lang="ts" setup>
import { computed, markRaw } from 'vue';
import * as Misskey from 'misskey-js';
import { useLibraryFilters } from '../library/filters.js';
import MkNoteMediaGrid from '@/components/MkNoteMediaGrid.vue';
import MkPagination from '@/components/MkPagination.vue';
import { Paginator } from '@/utility/paginator.js';

const props = defineProps<{
	user: Misskey.entities.UserDetailed;
	withControl: boolean;
}>();

const paginator = markRaw(new Paginator('users/notes', {
	limit: 15,
	computedParams: computed(() => ({
		userId: props.user.id,
		withFiles: true,
	})),
}));
useLibraryFilters(paginator, computed(() => props.withControl));
</script>

<style lang="scss" module>
.stream {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 7px;

	> [data-scroll-anchor] {
		border-radius: 10px;
		overflow: clip;
	}

	@media (max-width: 600px) { gap: 5px; }
}
</style>
