<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader ref="page" v-model:tab="tab" :actions="headerActions" :tabs="peers || events ? [] : headerTabs" :swipable="headerTabs.some(item => item.key === tab)" :communityHome="communityHome" :displayMyAvatar="communityHome && mobileLayout" :canOmitTitle="communityHome">
	<template v-if="events" #header>
		<div :class="[feed.bar, frame.bar]">
			<button type="button" class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ layout.eventLabel }}</strong>
			<button class="_button" :aria-label="i18n.ts.more" @click="eventMenu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</div>
	</template>
	<template v-else-if="peers" #header>
		<div :class="feed.bar">
			<button type="button" class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ layout.peers }}</strong>
			<button class="_button" :aria-label="i18n.ts.more" @click="peerMenu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</div>
	</template>
	<template v-else-if="tab === 'hot' || tab === 'topics'" #header>
		<MkPageHeader v-if="headerTabs.length" v-model:tab="tab" reserveActions :tabs="prefer.s.showPageTabBarBottom ? [] : headerTabs" :communityHome="communityHome" :displayMyAvatar="communityHome && mobileLayout" :canOmitTitle="communityHome" :actions="headerActions"/>
		<div v-if="tab !== 'hot' || !headerTabs.length" :class="[$style.navigation, { [$style.secondary]: headerTabs.length }]">
			<strong v-if="tab === 'hot'" :class="$style.pickTitle">
				<i class="ti ti-sparkles" aria-hidden="true"></i>{{ i18n.ts._community.recommended }}
			</strong>
			<div v-else :class="[feed.tabs, $style.topicTabs]" role="group" :aria-label="i18n.ts._community.topic">
				<button type="button" class="_button" :aria-pressed="section === 'topics'" @click="tab = 'topics'">{{ labels.findTopics }}</button>
				<button v-if="$i" type="button" class="_button" :aria-pressed="section === 'subscriptions'" @click="tab = 'subscriptions'">{{ i18n.ts._community.followingTopic }}</button>
				<button v-if="$i" type="button" class="_button" :class="$style.launch" :aria-expanded="creating" @click="creating = !creating">
					<i :class="creating ? 'ti ti-x' : 'ti ti-circle-plus'" aria-hidden="true"></i> {{ creating ? i18n.ts.close : labels.topicLaunch }}
				</button>
			</div>
			<div :class="$style.tools">
				<template v-if="tab === 'hot'">
					<button type="button" class="_button" :aria-label="growth.rankingRule" :aria-expanded="showRule" @click="showRule = !showRule">
						<i class="ti ti-info-circle" :class="$style.info" aria-hidden="true"></i>
						<span>{{ growth.rankingRule }}</span>
						<i class="ti" :class="showRule ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
					</button>
					<button type="button" class="_button" :aria-label="i18n.ts.reload" :disabled="busy" @click="reload"><i class="ti ti-refresh" aria-hidden="true"></i></button>
				</template>
				<button v-if="!headerTabs.length && !sidebarSearch" type="button" class="_button" :aria-label="i18n.ts.search" @click="search"><i class="ti ti-search" aria-hidden="true"></i></button>
			</div>
		</div>
		<div v-if="tab === 'hot' && showRule" :class="$style.rule">
			<div>{{ growth.rank }}</div>
			<button v-if="headerTabs.length" type="button" class="_textButton" :disabled="busy" @click="reload"><i class="ti ti-refresh" aria-hidden="true"></i> {{ i18n.ts.reload }}</button>
			<button v-if="$i" type="button" class="_textButton" @click="resetFeedback">{{ growth.resetPicks }}</button>
			<MkSwitch v-if="$i" :modelValue="personal" :ariaLabel="growth.topicPersonal" @update:modelValue="togglePersonal">{{ growth.topicPersonal }}</MkSwitch>
		</div>
	</template>
	<div v-if="tab === 'users'" :class="feed.feed">
		<div v-if="people.length > 1" class="_panel" :class="feed.tabs" role="group" :aria-label="layout.peers">
			<button v-for="item in people" :key="item.key" type="button" class="_button" :aria-pressed="section === item.key" @click="tab = item.key">
				{{ item.title }}
			</button>
		</div>
		<XHomeSidebar v-if="peers && section === 'users' && !expanded" embedded :roomsEnabled="$i?.policies.chatAvailability === 'available'" @expand="expanded = true"/>
	</div>
	<template v-if="tab === 'topics'">
		<div v-if="creating" :class="feed.feed" style="padding-bottom: 0;">
			<div class="_panel _gaps_s" :class="$style.create" @keydown.esc.stop="closeCreation">
				<strong>{{ labels.topicLaunch }}</strong>
				<MkInput v-model="name" autofocus :placeholder="labels.topicInput" :ariaLabel="labels.topicInput" @enter="write">
					<template v-if="!name.trim().match(/^[#＃]/)" #prefix><i class="ti ti-hash" aria-hidden="true"></i></template>
				</MkInput>
				<small v-if="name.trim() && !tag" role="alert">{{ labels.invalidTopic }}</small>
				<button v-else-if="lookupFailed" class="_textButton" @click="retry++">{{ i18n.ts.retry }}</button>
				<small v-else-if="checking" role="status">{{ i18n.ts.loading }}</small>
				<small v-else-if="!count">{{ labels.topicCreateHint }}</small>
				<div v-if="similar.length" :class="$style.matches">
					<small>{{ labels.topicMatch }}</small>
					<MkA v-for="item in similar" :key="item" :to="topicPath(item)" class="_nowrap">#{{ item }}</MkA>
				</div>
				<div v-if="tag" :class="$style.preview">
					<MkA v-if="count" class="_link" :to="topicPath(tag)">
						{{ i18n.tsx._community.publicPosts({ n: count }) }} · {{ labels.topicExisting }} <i class="ti ti-chevron-right" aria-hidden="true"></i>
					</MkA>
					<strong v-else class="_nowrap">#{{ tag }}</strong>
					<MkButton rounded primary small :disabled="writing || checking" @click="write"><i class="ti ti-pencil" aria-hidden="true"></i> {{ count ? labels.topicPost : labels.topicWrite }}</MkButton>
				</div>
			</div>
		</div>
		<XTopics discover :subscriptions="section === 'subscriptions'" @browse="tab = 'topics'">
			<XTopics :subscriptions="false" :class="$style.topicSearch"/>
		</XTopics>
	</template>
	<XEvents v-else-if="section === 'events'"/>
	<template v-else-if="section === 'users'">
		<XUsers v-if="!peers || expanded"/>
	</template>
	<XRoles v-else-if="section === 'roles'"/>
	<XFeatured v-else :key="tab" :refresh="refresh" :initialSection="section" :interest="initialTab" @busy="busy = $event"/>
</PageWithHeader>
</template>

<script lang="ts" setup>
import XFeatured from './explore.featured.vue';
import { computed, defineAsyncComponent, inject, ref, watch } from 'vue';
import { prefer } from '@/preferences.js';
import MkSwitch from '@/components/MkSwitch.vue';
import { recommendationFeedback } from '@/utility/recommendation-feedback.js';
import { discussionPreferences } from '@/utility/discussion-selection.js';
import { miLocalStorage } from '@/local-storage.js';
import MkInput from '@/components/MkInput.vue';
import MkButton from '@/components/MkButton.vue';
import { topicName, topicPath } from '@/utility/community-topics.js';
import { discussionPost } from '@/utility/discussion-post.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useGlobalEvent } from '@/events.js';
import frame from './library/library.module.scss';
import feed from './community-feed.module.scss';
import XHomeSidebar from '@/ui/_common_/home-sidebar.vue';
import XTopics from './explore.topics.vue';
import XUsers from './explore.users.vue';
import XRoles from './explore.roles.vue';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';
import { $i } from '@/i.js';

const XEvents = defineAsyncComponent(() => import('./explore.events.vue'));
const props = defineProps<{ initialTab?: string }>();
const router = useRouter();
const openSearch = inject('openCommunitySearch', () => router.push('/search'));
const sidebarSearch = inject('communitySidebarSearch', ref(false));
const personal = ref(discussionPreferences().personalize);

function resetFeedback() {
	if (!$i) return;
	try {
		recommendationFeedback($i.id).reset();
		reload();
	} catch { os.toast(i18n.ts._communitySearch.storageError); }
}

function togglePersonal(value: boolean) {
	if (!$i) return;
	try {
		const key = `topicPicks:${$i.id}` as const;
		miLocalStorage.setItemAsJson(key, { ...miLocalStorage.getItemAsJson(key), personal: value });
		personal.value = value;
		reload();
	} catch {
		os.toast(i18n.ts._communitySearch.storageError);
	}
}

const headerActions = computed(() => [
	...(tab.value === 'hot' && headerTabs.value.length ? [{
		icon: 'ti ti-adjustments-horizontal',
		text: growth.rankingRule,
		highlighted: showRule.value,
		handler: () => { showRule.value = !showRule.value; },
	}] : []),
	...(sidebarSearch.value ? [] : [{ icon: 'ti ti-search', text: i18n.ts.search, handler: search }]),
]);

const communityHome = inject('communityHome', ref(false));
const mobileLayout = inject('communityMobileLayout', ref(false));

function search() {
	if (mobileLayout.value && communityHome.value) openSearch();
	else router.push('/search');
}

const layout = i18n.ts._communityLayout;
const people = computed(() => [
	{ key: 'users', title: i18n.ts._community.explorePeople, icon: 'ti ti-user-search' },
	...($i?.policies.chatAvailability === 'available' ? [{ key: 'groups', title: i18n.ts._community.publicRooms, icon: 'ti ti-users-group' }] : []),
]);
const extra = computed(() => [
	{ key: 'hot', title: i18n.ts._community.recommended },
	...($i ? [
		{ key: 'polls', title: i18n.ts.poll },
	] : []),
]);

watch(() => props.initialTab, key => {
	if (['channels', 'categories', 'featured'].includes(key ?? '') && router.currentRoute.value.path === '/explore') router.replace('/explore', { hash: 'topics' });
}, { immediate: true });

const section = computed(() => {
	const key = props.initialTab;
	if (!key) return 'hot';
	if (key === 'subscriptions') return $i ? key : 'topics';
	if (key === 'groups' && !people.value.some(t => t.key === key)) return 'users';
	if (key === 'channels') return 'topics';
	if (key === 'roles' || key === 'events' || key === 'topics' || key === 'week') return key;
	return [...people.value, ...extra.value].find(t => t.key === key)?.key ?? 'topics';
});
const tab = computed({
	get: () => section.value === 'subscriptions' ? 'topics' : people.value.some(item => item.key === section.value) ? 'users' : section.value === 'week' ? 'hot' : section.value,
	set: (value: string) => {
		if (value === 'kuping') {
			router.push('/works');
			return;
		}
		if (value && router.currentRoute.value.path === '/explore') {
			router.replace('/explore', { hash: value === 'hot' ? undefined : value });
		}
	},
});

const labels = i18n.ts._community;
const growth = i18n.ts._communityGrowth;
const page = ref<{ scrollToTop: () => void }>();
const refresh = ref(0);
const busy = ref(false);
const showRule = ref(false);
const creating = ref(false);

function reload() {
	refresh.value++;
	page.value?.scrollToTop();
}

function closeCreation(event: KeyboardEvent) {
	if (!event.isComposing && event.keyCode !== 229) creating.value = false;
}

const writing = ref(false);
const name = ref('');
const tag = computed(() => topicName(name.value));
const count = ref(0);
const similar = ref<string[]>([]);
const checking = ref(false);
const lookupFailed = ref(false);
const retry = ref(0);
watch(section, () => {
	personal.value = discussionPreferences().personalize;
	creating.value = false;
	showRule.value = false;
	busy.value = false;
});
watch(creating, open => {
	if (open) page.value?.scrollToTop();
});
watch([creating, tag, retry], ([open, key], _, onCleanup) => {
	count.value = 0;
	similar.value = [];
	lookupFailed.value = false;
	checking.value = !!(open && key);
	if (!open || !key) return;
	const controller = new AbortController();
	const timeout = window.setTimeout(() => {
		controller.abort();
		checking.value = false;
		lookupFailed.value = true;
	}, 10000);
	const timer = window.setTimeout(async () => {
		const [result, matches] = await Promise.all([
			misskeyApi('hashtags/overview', { tag: key }, undefined, controller.signal).catch(() => null),
			misskeyApi('hashtags/discover', { query: key }, undefined, controller.signal).catch(() => null),
		]);
		window.clearTimeout(timeout);
		if (controller.signal.aborted) return;
		checking.value = false;
		lookupFailed.value = !result || !matches;
		count.value = result?.posts ?? 0;
		similar.value = (matches ?? []).map(row => row.tag).filter(item => item !== key).slice(0, 4);
	}, 350);
	onCleanup(() => {
		window.clearTimeout(timer);
		window.clearTimeout(timeout);
		controller.abort();
	});
});

async function write() {
	if (!$i || !tag.value || writing.value || checking.value) return;
	writing.value = true;
	try {
		await os.post(discussionPost(tag.value, $i.id));
	} finally {
		writing.value = false;
	}
}

useGlobalEvent('notePosted', note => {
	if (!writing.value || !tag.value || !note.tags?.includes(tag.value)) return;
	const postedTag = tag.value;
	creating.value = false;
	name.value = '';
	router.push('/tags/:tag', { params: { tag: postedTag } });
});

const events = computed(() => section.value === 'events');

function eventMenu(ev: MouseEvent) {
	os.popupMenu([
		{ type: 'link', text: i18n.ts.announcements, to: '/announcements' },
		{ text: i18n.ts.search, action: search },
	], ev.currentTarget as HTMLElement);
}

const peers = computed(() => communityHome.value && tab.value === 'users');
const expanded = ref(false);

function back() {
	if (expanded.value && section.value === 'users') expanded.value = false;
	else if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else tab.value = 'hot';
}

function peerMenu(ev: PointerEvent) {
	os.popupMenu([
		{ text: expanded.value ? i18n.ts._communityGrowth.people : i18n.ts._community.explorePeople, icon: 'ti ti-users', action: () => {
			expanded.value = !expanded.value;
			tab.value = 'users';
		} },
		{ text: i18n.ts.search, action: search },
		{ text: i18n.ts._community.topic, action: () => { tab.value = 'topics'; } },
	], ev.currentTarget ?? ev.target);
}

const headerTabs = computed(() => {
	if (communityHome.value && !mobileLayout.value) return [];
	return [
		{ key: 'hot', title: i18n.ts._community.recommended },
		{ key: 'topics', title: i18n.ts._community.topic },
		{ key: 'kuping', title: i18n.ts._kuping.name },
	];
});

definePage(() => ({
	needWideArea: peers.value || events.value,
	title: events.value ? layout.eventLabel : peers.value ? layout.peers : tab.value === 'topics' ? i18n.ts._community.topic : i18n.ts._community.recommended,
	icon: tab.value === 'topics' ? 'ti ti-hash' : 'ti ti-sparkles',
}));
</script>

<style lang="scss" module>
.pickTitle {
	display: flex;
	gap: 8px;
	align-items: center;
	min-height: 52px;
	margin-inline-start: 12px;
	i { color: var(--MI_THEME-accent); font-size: 1.2em; }
}
.navigation, .rule {
	max-width: var(--home-width, 740px);
	margin-inline: auto;
	background: var(--MI_THEME-panel);
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
	box-sizing: border-box;
}
.navigation {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	align-items: center;
	> :first-child { grid-column: 1; border-radius: inherit; }
	&:has(+ .rule) { border-radius: 0; }
	&:has(.tools > button) {
		grid-template-columns: minmax(0, 1fr) auto;
		> :first-child { grid-column: 1; justify-content: flex-start; padding-inline-start: 8px; }
	}
}
.tools {
	display: flex;
	padding-inline-end: 6px;
	button {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		min-width: 44px;
		gap: 6px;
		font-size: 17px;
		span { font-size: .93rem; }
		&[aria-expanded=true] { color: var(--MI_THEME-accent); }
	}
	&:not(:has(button)) { display: none; }
}
.rule {
	padding: 10px 16px;
	font-size: .93rem;
	line-height: 1.6;
	max-height: 25dvh;
	overflow: auto;
	> button { margin-inline-end: 16px; min-height: 44px; }
}
.secondary {
	border-top: 1px solid var(--MI_THEME-divider);
	> :first-child { min-height: 54px; }
}
@media (max-width: 960px) {
	.navigation, .rule { border-radius: 0; }
}
.info { display: none; }
@media (max-width: 360px) {
	.tools button span, .tools button span + i { display: none; }
	.info { display: inline-block; }
	.navigation > :first-child button { padding-inline: 7px; }
}
.topicTabs {
	gap: 2px;
	padding-inline: 8px;
	button { padding-inline: clamp(8px, 2vw, 16px); }
	button.launch {
		align-self: center;
		min-height: var(--MI-actionHeight);
		border-radius: 20px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-size: .93em;
		margin-left: 6px;
	}
}
.create {
	padding: 16px;
	small { line-height: 1.5; opacity: .8; }
}
.topicSearch.topicSearch {
	width: 100%;
	padding: 0;
}
.matches {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	align-items: center;
	a { max-width: 100%; padding: 8px 12px; border-radius: 24px; color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); }
}
.preview {
	display: flex;
	gap: 10px;
	align-items: center;
	justify-content: space-between;
	a, strong { min-width: 0; overflow-wrap: anywhere; }
	button { flex: none; }
}
</style>
