<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="posts.length" class="_panel" :class="$style.shelf">
	<header>
		<strong>{{ posts[0]?.creation?.showcase ? i18n.ts._portfolio.selected : i18n.ts._portfolio.gallery }}</strong>
		<MkA class="_link" :to="userPage(user, 'gallery')">{{ i18n.ts._portfolio.viewAll }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	</header>
	<div :class="$style.grid" :style="{ gridTemplateColumns: `repeat(${posts.length}, minmax(0, 1fr))` }">
		<MkGalleryPostPreview v-for="post in posts" :key="post.id" :post="post" compact shelf/>
	</div>
</section>
</template>

<script lang="ts" setup>
import { onActivated, onMounted, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { userPage } from '@@/js/user.js';
import MkGalleryPostPreview from '@/components/MkGalleryPostPreview.vue';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const props = defineProps<{ user: entities.User }>();
const posts = shallowRef<entities.GalleryPost[]>([]);
let last = 0;
let revision = 0;

async function refresh(force = false): Promise<void> {
	if (!force && Date.now() - last < 60000) return;
	last = Date.now();
	const current = ++revision;
	const result = await misskeyApi('users/gallery/posts', { userId: props.user.id, limit: 3, order: 'showcase' }).catch(() => []);
	if (current === revision) posts.value = result[0]?.creation?.showcase ? result.filter(item => item.creation?.showcase) : result;
}

onMounted(() => refresh());
onActivated(() => refresh());
useGlobalEvent('galleryUpdated', post => {
	if (post.userId === props.user.id) void refresh(true);
});
useGlobalEvent('galleryDeleted', id => {
	if (id === props.user.id) void refresh(true);
});
</script>

<style lang="scss" module>
.shelf {
	padding: var(--MI-margin, 16px);
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 12px;
		a { font-size: .9em; }
	}
}
.grid {
	display: grid;
	&:has(> :only-child) { max-width: 260px; }
	gap: 8px;
}
</style>
