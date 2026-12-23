<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer" style="--MI_SPACER-w: 700px;">
	<div class="_buttons" :class="$style.actions">
		<MkA v-if="user.id === $i?.id" class="_link" to="/gallery/new"><i class="ti ti-plus" aria-hidden="true"></i> {{ i18n.ts._creator.publish }}</MkA>
		<MkA class="_link" to="/gallery">{{ i18n.ts._portfolio.open }}</MkA>
	</div>
	<XKinds v-model="kind"/>
	<MkPagination v-slot="{items}" :paginator="paginator">
		<div :class="$style.root">
			<div v-for="post in items" :key="post.id" :class="$style.item">
				<MkGalleryPostPreview :post="post" compact hideAuthor portfolio/>
				<MkA v-if="user.id === $i?.id" :class="$style.edit" :to="'/gallery/' + post.id + '/edit'" :aria-label="i18n.ts.edit + ' · ' + post.title">
					<i class="ti ti-pencil" aria-hidden="true"></i>
				</MkA>
			</div>
		</div>
	</MkPagination>
</div>
</template>

<script lang="ts" setup>
import { computed, markRaw, ref } from 'vue';
import * as Misskey from 'misskey-js';
import type { ArtKind } from '../gallery/portfolio.js';
import XKinds from '../gallery/kinds.vue';
import MkGalleryPostPreview from '@/components/MkGalleryPostPreview.vue';
import MkPagination from '@/components/MkPagination.vue';
import { useGlobalEvent } from '@/events.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { Paginator } from '@/utility/paginator.js';

const props = withDefaults(defineProps<{
	user: Misskey.entities.User;
}>(), {
});

const kind = ref<ArtKind>();
const paginator = markRaw(new Paginator('users/gallery/posts', {
	limit: 12,
	ranked: true,
	canFetchDetection: 'limit',
	computedParams: computed(() => ({
		userId: props.user.id,
		kind: kind.value,
		order: 'portfolio' as const,
	})),
}));

useGlobalEvent('galleryDeleted', id => {
	if (props.user.id === id) paginator.reload();
});
useGlobalEvent('galleryUpdated', updated => {
	if (props.user.id === updated.userId) paginator.reload();
});
</script>

<style lang="scss" module>
.actions {
	justify-content: space-between;
	line-height: 44px;
}

.item {
	position: relative;
	min-width: 0;
}
.edit {
	position: absolute;
	top: 6px;
	inset-inline-end: 6px;
	display: grid;
	place-items: center;
	width: 38px;
	height: 38px;
	border-radius: 50%;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	&:hover { color: var(--MI_THEME-accent); }
}
.root {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;
	margin-block: 12px;
	@container (min-width: 630px) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
