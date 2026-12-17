<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="frame.bar" :title="i18n.ts.channel" fallback="/explore">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="[frame.body, ui.body]">
		<template v-if="tab === 'home'">
			<MkPagination v-slot="{ items }" :paginator="featuredPaginator">
				<MkA :class="ui.hero" :to="'/channels/' + items[0].id">
					<img v-if="items[0].bannerUrl && !items[0].isSensitive && !prefer.s.dataSaver.media" :class="ui.cover" :src="items[0].bannerUrl" alt="" referrerpolicy="no-referrer"/>
					<div :class="ui.info">
						<small>{{ labels.featuredChannel }} <template v-if="items[0].isSensitive">· {{ i18n.ts.sensitive }}</template></small>
						<h2>{{ items[0].name }}</h2>
						<div v-if="!items[0].isSensitive" :class="ui.summary">{{ items[0].description }}</div>
						<span :class="ui.action">{{ labels.enterChannel }}</span>
					</div>
				</MkA>
				<div v-if="!$i">
					<MkChannelPreview v-for="item in items.slice(1)" :key="item.id" compact :channel="item"/>
				</div>
			</MkPagination>
		</template>
		<h2 v-if="tab !== 'home' || $i" :class="[frame.heading, ui.heading]">
			{{ tab === 'home' ? labels.myChannels : headerTabs.find(item => item.key === tab)?.title }}
			<MkA v-if="(tab === 'home' || tab === 'owned') && $i?.policies.canCreateChannel" :class="ui.action" to="/channels/new">{{ labels.newChannel }}</MkA>
		</h2>
		<div v-if="tab === 'search'" class="_gaps">
			<div class="_gaps">
				<MkInput v-model="searchQuery" :large="true" :autofocus="true" type="search" :ariaLabel="i18n.ts.search" @enter="search">
					<template #prefix><i class="ti ti-search"></i></template>
				</MkInput>
				<MkRadios
					v-model="searchType"
					:options="[
						{ value: 'nameAndDescription', label: i18n.ts._channel.nameAndDescription },
						{ value: 'nameOnly', label: i18n.ts._channel.nameOnly },
					]"
					@update:modelValue="search()"
				>
				</MkRadios>
				<MkButton large primary gradate rounded @click="search">{{ i18n.ts.search }}</MkButton>
			</div>

			<MkFoldableSection v-if="channelPaginator">
				<template #header>{{ i18n.ts.searchResult }}</template>
				<MkChannelList :key="key" :paginator="channelPaginator"/>
			</MkFoldableSection>
		</div>
		<MkPagination v-else-if="list" :key="tab" :paginator="list">
			<template #default="{ items }">
				<div>
					<MkChannelPreview v-for="item in items" :key="item.id" compact :channel="item"/>
				</div>
			</template>
			<template #empty>
				<MkResult type="empty">
					<button v-if="tab !== 'featured'" class="_button _link" @click="tab = 'featured'">{{ i18n.ts._community.allChannels }}</button>
				</MkResult>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw, onMounted, ref, shallowRef } from 'vue';
import MkChannelPreview from '@/components/MkChannelPreview.vue';
import MkChannelList from '@/components/MkChannelList.vue';
import MkPagination from '@/components/MkPagination.vue';
import MkInput from '@/components/MkInput.vue';
import MkRadios from '@/components/MkRadios.vue';
import MkButton from '@/components/MkButton.vue';
import MkFoldableSection from '@/components/MkFoldableSection.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import ui from './discovery.module.scss';
import frame from './library/library.module.scss';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { Paginator } from '@/utility/paginator.js';
import { $i } from '@/i.js';

const labels = i18n.ts._communityDiscovery;

type SearchType = 'nameAndDescription' | 'nameOnly';

const props = defineProps<{
	query: string;
	type?: SearchType;
}>();

const key = ref('');
const tab = ref('home');
const searchQuery = ref('');
const searchType = ref<SearchType>('nameAndDescription');
const channelPaginator = shallowRef();

onMounted(() => {
	searchQuery.value = props.query ?? '';
	searchType.value = props.type ?? 'nameAndDescription';
});

const featuredPaginator = markRaw(new Paginator('channels/featured', {
	limit: 10,
	noPaging: true,
}));
const favoritesPaginator = markRaw(new Paginator('channels/my-favorites', {
	limit: 100,
	noPaging: true,
}));
const followingPaginator = markRaw(new Paginator('channels/followed', {
	limit: 10,
}));
const ownedPaginator = markRaw(new Paginator('channels/owned', {
	limit: 10,
}));

async function search() {
	const query = searchQuery.value.toString().trim();

	if (!query) {
		channelPaginator.value = null;
		return;
	}

	const type = searchType.value.toString().trim();

	if (type !== 'nameAndDescription' && type !== 'nameOnly') {
		console.error(`Unrecognized search type: ${type}`);
		return;
	}

	channelPaginator.value = markRaw(new Paginator('channels/search', {
		limit: 10,
		params: {
			query,
			type: type,
		},
	}));

	key.value = query + type;
}

const list = computed(() => {
	if (tab.value === 'featured') return featuredPaginator;
	if (!$i) return null;
	if (tab.value === 'favorites') return favoritesPaginator;
	if (tab.value === 'following') return followingPaginator;
	return ownedPaginator;
});

function menu(ev: MouseEvent) {
	os.popupMenu(headerTabs.filter(item => item.key !== tab.value && ($i || ['home', 'featured', 'search'].includes(item.key))).map(item => ({
		text: item.title, icon: item.icon, action: () => { tab.value = item.key; },
	})), ev.currentTarget as HTMLElement);
}

const headerTabs = [{
	key: 'home',
	title: i18n.ts.channel,
	icon: 'ti ti-device-tv',
}, {
	key: 'search',
	title: i18n.ts.search,
	icon: 'ti ti-search',
}, {
	key: 'featured',
	title: i18n.ts._channel.featured,
	icon: 'ti ti-comet',
}, {
	key: 'favorites',
	title: i18n.ts.favorites,
	icon: 'ti ti-star',
}, {
	key: 'following',
	title: i18n.ts._channel.following,
	icon: 'ti ti-eye',
}, {
	key: 'owned',
	title: i18n.ts._channel.owned,
	icon: 'ti ti-edit',
}];

definePage(() => ({
	title: i18n.ts.channel,
	icon: 'ti ti-device-tv',
}));
</script>
