<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="frame.bar" :title="i18n.ts.channel" fallback="/explore">
			<button class="_button" :aria-label="i18n.ts.search" :aria-pressed="tab === 'search'" @click="toggleSearch"><i class="ti ti-search" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="[frame.body, ui.body]">
		<div v-if="$i" :class="[frame.tabs, $style.tabs]" role="group" :aria-label="i18n.ts.channel">
			<button v-for="item in headerTabs" :key="item.key" class="_button" :aria-pressed="tab === item.key" @click="tab = item.key">{{ item.title }}</button>
			<MkA v-if="(tab === 'home' || tab === 'owned') && $i.policies.canCreateChannel" :class="[ui.action, $style.create]" to="/channels/new"><i class="ti ti-plus" aria-hidden="true"></i> {{ labels.newChannel }}</MkA>
		</div>
		<template v-if="tab === 'home'">
			<p :class="$style.hint">{{ i18n.ts._creationHub.channel }}</p>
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
				<div>
					<MkChannelPreview v-for="item in items.slice(1)" :key="item.id" compact :channel="item"/>
				</div>
			</MkPagination>
		</template>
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
					<button class="_button _link" @click="tab = 'home'">{{ i18n.ts._community.allChannels }}</button>
				</MkResult>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw, ref, shallowRef, watch } from 'vue';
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
import { prefer } from '@/preferences.js';
import { Paginator } from '@/utility/paginator.js';
import { $i } from '@/i.js';

const labels = i18n.ts._communityDiscovery;

type SearchType = 'nameAndDescription' | 'nameOnly';

const props = defineProps<{
	query?: string;
	type?: SearchType;
}>();

const key = ref('');
const tab = ref(props.query?.trim() ? 'search' : 'home');
let previousTab = 'home';

function toggleSearch() {
	if (tab.value === 'search') {
		tab.value = previousTab;
	} else {
		previousTab = tab.value;
		tab.value = 'search';
	}
}

const searchQuery = ref('');
const searchType = ref<SearchType>('nameAndDescription');
const channelPaginator = shallowRef();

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

watch(() => [props.query, props.type] as const, ([query, type]) => {
	searchQuery.value = query?.trim() ?? '';
	searchType.value = type === 'nameOnly' ? type : 'nameAndDescription';
	tab.value = searchQuery.value ? 'search' : 'home';
	search();
}, { immediate: true });

const list = computed(() => {
	if (!$i) return null;
	if (tab.value === 'favorites') return favoritesPaginator;
	if (tab.value === 'following') return followingPaginator;
	return tab.value === 'owned' ? ownedPaginator : null;
});

const headerTabs = [
	{ key: 'home', title: i18n.ts._channel.featured },
	{ key: 'following', title: i18n.ts._community.following },
	{ key: 'favorites', title: i18n.ts.favorites },
	{ key: 'owned', title: i18n.ts._creationHub.mine },
];

definePage(() => ({
	title: i18n.ts.channel,
	icon: 'ti ti-device-tv',
}));
</script>

<style lang="scss" module>
.hint {
	margin: 12px 0;
	font-size: .93em;
	line-height: 1.6;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
}

div.tabs {
	margin-bottom: 14px;
	button { min-height: 44px; padding-inline: 9px; }
}
.create {
	margin-inline-start: auto;
	min-height: 44px;
}
</style>
