<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :actions="headerActions" :tabs="headerTabs" :swipable="true">
	<div class="_spacer" style="--MI_SPACER-w: 1400px;">
		<div v-if="tab === 'explore'">
			<MkFoldableSection class="_margin">
				<template #header><i class="ti ti-clock"></i>{{ i18n.ts.recentPosts }}</template>
				<MkPagination v-slot="{items}" :paginator="recentPostsPaginator">
					<div :class="$style.items">
						<MkGalleryPostPreview v-for="post in items" :key="post.id" :post="post" compact/>
					</div>
				</MkPagination>
			</MkFoldableSection>
			<MkFoldableSection class="_margin">
				<template #header><i class="ti ti-comet"></i>{{ i18n.ts.popularPosts }}</template>
				<MkPagination v-slot="{items}" :paginator="popularPostsPaginator">
					<div :class="$style.items">
						<MkGalleryPostPreview v-for="post in items" :key="post.id" :post="post" compact/>
					</div>
				</MkPagination>
			</MkFoldableSection>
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
			<MkA to="/gallery/new" class="_link" style="margin: 16px;"><i class="ti ti-plus"></i> {{ i18n.ts.postToGallery }}</MkA>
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
import { watch, ref, computed, markRaw } from 'vue';
import MkFoldableSection from '@/components/MkFoldableSection.vue';
import MkPagination from '@/components/MkPagination.vue';
import MkGalleryPostPreview from '@/components/MkGalleryPostPreview.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { Paginator } from '@/utility/paginator.js';

import { useGlobalEvent } from '@/events.js';
import { $i } from '@/i.js';
import MkInfo from '@/components/MkInfo.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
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

const router = useRouter();

const props = defineProps<{
	tag?: string;
}>();

const tab = ref('explore');
watch(tab, value => { if (value === 'series') loadSeries(); });
useGlobalEvent('gallerySeriesSaved', () => {
	if (tab.value === 'series') loadSeries();
});
const tagsRef = ref();

const recentPostsPaginator = markRaw(new Paginator('gallery/posts', {
	limit: 6,
}));
const popularPostsPaginator = markRaw(new Paginator('gallery/featured', {
	noPaging: true,
}));
const myPostsPaginator = markRaw(new Paginator('i/gallery/posts', {
	limit: 5,
}));
const likedPostsPaginator = markRaw(new Paginator('i/gallery/likes', {
	limit: 5,
}));

watch(() => props.tag, () => {
	if (tagsRef.value) tagsRef.value.tags.toggleContent(props.tag == null);
});

const headerActions = computed(() => [{
	icon: 'ti ti-plus',
	text: i18n.ts.create,
	handler: () => {
		router.push('/gallery/new');
	},
}]);

const headerTabs = computed(() => [{
	key: 'explore',
	title: i18n.ts.explore,
	icon: 'ti ti-icons',
}, {
	key: 'liked',
	title: i18n.ts._gallery.liked,
	icon: 'ti ti-heart',
}, {
	key: 'my',
	title: i18n.ts._gallery.my,
	icon: 'ti ti-edit',
}, ...($i ? [{ key: 'series', title: i18n.ts._portfolio.library, icon: 'ti ti-books' }] : [])]);

definePage(() => ({
	title: i18n.ts._communityTools.gallery,
	icon: 'ti ti-icons',
}));
</script>

<style lang="scss" module>
.items {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 16px 10px;
}
</style>
