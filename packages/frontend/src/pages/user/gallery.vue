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
	<MkPagination v-slot="{items}" :paginator="paginator" withControl>
		<div :class="$style.root">
			<div v-for="post in items" :key="post.id" :class="$style.card">
				<MkGalleryPostPreview :post="post" compact/>
				<small v-if="post.creation" class="_nowrap">{{ i18n.ts._portfolio[post.creation.kind] }} · {{ post.creation.series || i18n.ts._portfolio[post.creation.rights] }}</small>
			</div>
		</div>
	</MkPagination>
</div>
</template>

<script lang="ts" setup>
import { computed, markRaw } from 'vue';
import * as Misskey from 'misskey-js';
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

const paginator = markRaw(new Paginator('users/gallery/posts', {
	limit: 6,
	computedParams: computed(() => ({
		userId: props.user.id,
	})),
}));

useGlobalEvent('galleryUpdated', updated => {
	if (props.user.id === updated.userId) paginator.reload();
});
</script>

<style lang="scss" module>
.actions {
	justify-content: space-between;
	line-height: 44px;
}

.root {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 136px), 1fr));
	grid-gap: 12px;
	margin-block: 16px;
}

.card {
	min-width: 0;
	overflow: hidden;
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
	small {
		display: block;
		padding: 0 10px 10px;
		color: var(--MI_THEME-muted);
	}
}
</style>
