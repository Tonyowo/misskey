<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :tabs="headerTabs" :swipable="true">
	<div class="_spacer" style="--MI_SPACER-w: 740px;">
		<div v-if="tab !== 'search'" class="_panel" :class="creation.intro">
			<span>{{ tab === 'saved' ? i18n.ts._community.privateSaves : labels.art }}</span>
			<MkA v-if="$i" to="/gallery/new"><i class="ti ti-plus" aria-hidden="true"></i>{{ labels.upload }}</MkA>
		</div>
		<div v-if="tab === 'recent'" class="_gaps">
			<div :class="$style.sort" role="group" :aria-label="i18n.ts.sort">
				<button class="_button" :aria-pressed="!popular" @click="popular = false">{{ labels.recent }}</button>
				<button class="_button" :aria-pressed="popular" @click="popular = true">{{ i18n.ts._communitySearch.popular }}</button>
			</div>
			<XKinds v-model="kind"/>
			<MkPagination v-if="popular" v-slot="{items}" :paginator="popularPostsPaginator">
				<div :class="$style.items">
					<MkGalleryPostPreview v-for="post in items" :key="post.id" :post="post" compact/>
				</div>
			</MkPagination>
			<MkPagination v-else v-slot="{items}" :paginator="recentPostsPaginator">
				<div :class="$style.items">
					<MkGalleryPostPreview v-for="post in items" :key="post.id" :post="post" compact/>
				</div>
			</MkPagination>
		</div>
		<div v-else-if="tab === 'saved'">
			<MkPagination v-slot="{items}" :paginator="savedPostsPaginator">
				<div :class="$style.items">
					<MkGalleryPostPreview v-for="post in items" :key="post.id" :post="post" compact/>
				</div>
			</MkPagination>
		</div>
		<div v-else-if="tab === 'series'">
			<XUpdates/>
			<MkLoading v-if="busy"/>
			<MkError v-else-if="failed" @retry="loadSeries"/>
			<XSeries v-for="row in saved" :key="row.key" :userId="row.userId" :name="row.series" @remove="saved = saved.filter(item => item.key !== row.key)"/>
			<MkInfo v-if="!busy && !failed && !saved.length">{{ i18n.ts.nothing }}</MkInfo>
		</div>
		<div v-else-if="tab === 'liked'">
			<MkPagination v-slot="{items}" :paginator="likedPostsPaginator">
				<div :class="$style.items">
					<MkGalleryPostPreview v-for="like in items" :key="like.id" :post="like.post" compact/>
				</div>
			</MkPagination>
		</div>
		<div v-else-if="tab === 'my'">
			<MkPagination v-slot="{items}" :paginator="myPostsPaginator">
				<div :class="$style.items">
					<MkGalleryPostPreview v-for="post in items" :key="post.id" :post="post" compact/>
				</div>
			</MkPagination>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, watch, ref, markRaw } from 'vue';
import MkPagination from '@/components/MkPagination.vue';
import MkGalleryPostPreview from '@/components/MkGalleryPostPreview.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { useCreationTabs } from '@/composables/use-creation-tabs.js';
import creation from '@/pages/creation.module.scss';
import { Paginator } from '@/utility/paginator.js';

import { useGlobalEvent } from '@/events.js';
import { $i } from '@/i.js';
import MkInfo from '@/components/MkInfo.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import type { ArtKind } from './portfolio.js';
import XKinds from './kinds.vue';
import XUpdates from './series-updates.vue';
import XSeries from './series.vue';
import { readSeries, seriesScope } from './series.js';

const saved = ref<ReturnType<typeof readSeries>>([]);
const busy = ref(false);
const failed = ref(false);

async function loadSeries() {
	if (busy.value) return;
	busy.value = true;
	failed.value = false;
	try {
		saved.value = readSeries(await misskeyApi<Record<string, unknown>>('i/registry/get-all', { scope: seriesScope }));
	} catch {
		failed.value = true;
	} finally {
		busy.value = false;
	}
}

const props = defineProps<{ initialTab?: string }>();
const { tab, headerTabs, labels } = useCreationTabs('gallery', () => props.initialTab);

const popular = ref(false);
watch(tab, value => { if (value === 'series') loadSeries(); }, { immediate: true });
useGlobalEvent('gallerySeriesSaved', () => {
	if (tab.value === 'series') loadSeries();
});

const kind = ref<ArtKind>();
const filter = computed(() => ({ kind: kind.value }));
const savedPostsPaginator = markRaw(new Paginator('i/gallery/posts', {
	limit: 12,
	params: { saved: true },
}));
useGlobalEvent('galleryBookmarkChanged', () => {
	if (tab.value === 'saved') savedPostsPaginator.reload();
});

const recentPostsPaginator = markRaw(new Paginator('gallery/posts', {
	limit: 12,
	computedParams: filter,
}));
const popularPostsPaginator = markRaw(new Paginator('gallery/featured', {
	limit: 18,
	computedParams: filter,
	noPaging: true,
}));
const myPostsPaginator = markRaw(new Paginator('i/gallery/posts', {
	limit: 5,
}));
const likedPostsPaginator = markRaw(new Paginator('i/gallery/likes', {
	limit: 5,
}));

function refreshPosts(): void {
	switch (tab.value) {
		case 'recent': (popular.value ? popularPostsPaginator : recentPostsPaginator).reload(); break;
		case 'saved': savedPostsPaginator.reload(); break;
		case 'liked': likedPostsPaginator.reload(); break;
		case 'my': myPostsPaginator.reload(); break;
		case 'series': void loadSeries(); break;
	}
}

useGlobalEvent('galleryDeleted', refreshPosts);
useGlobalEvent('galleryUpdated', refreshPosts);

definePage(() => ({
	title: i18n.ts._communityTools.gallery,
	icon: 'ti ti-icons',
}));
</script>

<style lang="scss" module>
.sort {
	display: flex;
	gap: 6px;

	button { min-height: 44px; padding: 0 16px; border-radius: 22px; }
	button[aria-pressed="true"] { color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); }
}

.items {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	@container (min-width: 630px) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	gap: 16px 10px;
}
</style>
