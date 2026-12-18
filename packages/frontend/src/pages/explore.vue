<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :actions="headerActions" :tabs="peers || events ? [] : headerTabs" :swipable="!peers && !events" :communityHome="communityHome" :displayMyAvatar="communityHome && mobileLayout" :canOmitTitle="communityHome">
	<template v-if="events" #header>
		<div :class="[feed.bar, frame.bar]">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="tab = 'featured'"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ layout.eventLabel }}</strong>
			<button class="_button" :aria-label="i18n.ts.more" @click="eventMenu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</div>
	</template>
	<template v-else-if="peers" #header>
		<div :class="feed.bar">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="backFromPeers"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ layout.peers }}</strong>
			<button class="_button" :aria-label="i18n.ts.more" @click="peerMenu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</div>
	</template>
	<div v-if="tab === 'users'" :class="feed.feed">
		<div v-if="people.length > 1" class="_panel" :class="feed.tabs" role="group" :aria-label="layout.peers">
			<button v-for="item in people" :key="item.key" type="button" class="_button" :aria-pressed="section === item.key" @click="tab = item.key">
				{{ item.title }}
			</button>
		</div>
		<XHomeSidebar v-if="peers && section === 'users' && !expanded" embedded discovering :roomsEnabled="$i?.policies.chatAvailability === 'available'" @expand="expanded = true"/>
	</div>
	<template v-if="tab === 'topics'">
		<div v-if="$i" :class="feed.feed">
			<div class="_panel" :class="feed.tabs" role="group" :aria-label="i18n.ts._community.topic">
				<button type="button" class="_button" :aria-pressed="section === 'topics'" @click="tab = 'topics'">{{ i18n.ts._creationHub.topics }}</button>
				<button type="button" class="_button" :aria-pressed="section === 'subscriptions'" @click="tab = 'subscriptions'">{{ layout.mySubscriptions }}</button>
			</div>
		</div>
		<XTopics :subscriptions="section === 'subscriptions'" @browse="tab = 'topics'"/>
	</template>
	<XEvents v-else-if="section === 'events'"/>
	<template v-else-if="section === 'users'">
		<XUsers v-if="!peers || expanded"/>
	</template>
	<XRoles v-else-if="section === 'roles'"/>
	<XFeatured v-else-if="section !== 'channels'" :key="tab" :initialSection="section" :interest="initialTab"/>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, ref, watch } from 'vue';
import frame from './library/library.module.scss';
import feed from './community-feed.module.scss';
import XHomeSidebar from '@/ui/_common_/home-sidebar.vue';
import XFeatured from './explore.featured.vue';
import XTopics from './explore.topics.vue';
import XUsers from './explore.users.vue';
import XRoles from './explore.roles.vue';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { $i } from '@/i.js';

const XEvents = defineAsyncComponent(() => import('./explore.events.vue'));
const props = defineProps<{ initialTab?: string }>();
const router = useRouter();
const sidebarSearch = inject('communitySidebarSearch', ref(false));
const headerActions = computed(() => sidebarSearch.value ? [] : [{
	icon: 'ti ti-search',
	text: i18n.ts.search,
	handler: () => router.push('/search'),
}]);

const communityHome = inject('communityHome', ref(false));
const mobileLayout = inject('communityMobileLayout', ref(false));
const layout = i18n.ts._communityLayout;
const people = computed(() => [
	{ key: 'users', title: i18n.ts._community.explorePeople, icon: 'ti ti-user-search' },
	...($i?.policies.chatAvailability === 'available' ? [{ key: 'groups', title: i18n.ts._community.publicRooms, icon: 'ti ti-users-group' }] : []),
]);
const extra = computed(() => [
	{ key: 'hot', title: i18n.ts._communitySearch.popular },
	...($i ? [
		{ key: 'polls', title: i18n.ts.poll },
	] : []),
]);

watch(() => props.initialTab, key => {
	if (key === 'channels' && router.currentRoute.value.path === '/explore') router.replace('/channels');
}, { immediate: true });

const section = computed(() => {
	const key = props.initialTab;
	if (key === 'subscriptions') return $i ? key : 'topics';
	if (key === 'groups' && !people.value.some(t => t.key === key)) return 'users';
	if (key === 'channels' || key === 'roles' || key === 'events' || key === 'topics' || key === 'week') return key;
	return [...people.value, ...extra.value].find(t => t.key === key)?.key ?? 'featured';
});
const tab = computed({
	get: () => section.value === 'subscriptions' ? 'topics' : people.value.some(item => item.key === section.value) ? 'users' : section.value === 'week' ? 'hot' : section.value,
	set: (value: string) => {
		if (value && router.currentRoute.value.path === '/explore') {
			router.replace('/explore', { hash: value === 'featured' ? undefined : value });
		}
	},
});

const events = computed(() => section.value === 'events');

function eventMenu(ev: MouseEvent) {
	os.popupMenu([
		{ type: 'link', text: i18n.ts.announcements, to: '/announcements' },
		{ type: 'link', text: i18n.ts.search, to: '/search' },
	], ev.currentTarget as HTMLElement);
}

const peers = computed(() => communityHome.value && tab.value === 'users');
const expanded = ref(false);

function backFromPeers() {
	if (expanded.value && section.value === 'users') expanded.value = false;
	else tab.value = 'featured';
}

function peerMenu(ev: PointerEvent) {
	os.popupMenu([
		{ text: expanded.value ? i18n.ts._communityGrowth.people : i18n.ts._community.explorePeople, icon: 'ti ti-users', action: () => {
			expanded.value = !expanded.value;
			tab.value = 'users';
		} },
		{ type: 'link', text: i18n.ts.search, to: '/search' },
		{ text: i18n.ts._community.topic, action: () => { tab.value = 'topics'; } },
	], ev.currentTarget ?? ev.target);
}

const headerTabs = computed(() => {
	const selected = extra.value.find(item => item.key === tab.value);
	const title = tab.value === 'events' ? i18n.ts._communityGrowth.events : tab.value === 'roles' ? layout.roles : selected?.title;
	return [
		{ key: 'featured', title: layout.browseTopics },
		{ key: 'topics', title: i18n.ts._community.topic },
		{ key: 'users', title: layout.peers },
		{
			key: title ? tab.value : '',
			title: title ?? i18n.ts.more,
			dropdown: true,
			onClick: (ev: PointerEvent) => {
				os.popupMenu([
					{ text: layout.eventLabel, action: () => { tab.value = 'events'; } },
					...extra.value.map(item => ({
						text: item.title,
						action: () => { tab.value = item.key; },
					})),
					{ type: 'link', text: i18n.ts._communityTools.gallery, to: '/gallery' },
					{ type: 'link', text: i18n.ts._communityTools.pages, to: '/pages' },
					{ type: 'link', text: layout.about, to: '/about' },
				], ev.currentTarget ?? ev.target);
			},
		},
	];
});

definePage(() => ({
	needWideArea: peers.value || events.value,
	title: events.value ? layout.eventLabel : peers.value ? layout.peers : i18n.ts._community.discover,
	icon: 'ti ti-compass',
}));
</script>
