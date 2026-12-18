<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="selected" :actions="headerActions" :tabs="$i ? headerTabs : headerTabsWhenNotLogin" :swipable="true" :displayMyAvatar="!communityHome || mobileLayout" :communityHome="communityHome" :canOmitTitle="true">
	<div ref="rootEl" class="_spacer" :class="{ [$style.feed]: communityHome }" :style="{ '--MI_SPACER-w': communityHome ? 'var(--home-width)' : '760px' }">
		<XSeason v-if="!$i" style="margin-bottom: var(--MI-margin);"/>
		<MkTip v-if="!communityHome && !featured && isBasicTimeline(src)" :k="`tl.${src}`" style="margin-bottom: var(--MI-margin);">
			{{ i18n.ts._timelineDescription[src] }}
		</MkTip>
		<MkPostForm
			v-if="quickOpen && $i" v-show="!mobileLayout"
			ref="quickForm" quick class="_panel" :class="[$style.postForm, $style.quickForm]"
			:localDraftKey="'quick:' + $i.id" :initialAction="quickAction" freezeAfterPosted
			@cancel="closeQuickForm" @esc="closeQuickForm" @posted="finishQuickForm"
		/>
		<MkPostForm v-else-if="showFixedPostForm && desktopVisited && $i" v-show="!mobileLayout" :autofocus="false" :class="$style.postForm" class="_panel" fixed style="margin-bottom: var(--MI-margin);"/>
		<div v-else-if="communityHome && !mobileLayout && $i" :class="$style.compose" class="_panel">
			<button ref="quickPrompt" type="button" class="_button" :class="$style.prompt" @click="openQuickForm()">
				<MkAvatar :user="$i" :class="$style.avatar" :link="false"/>
				{{ i18n.ts._communityLayout.quickPost }}
			</button>
			<button type="button" class="_button" :aria-label="i18n.ts._community.media" @click="openQuickForm('media')"><i class="ti ti-photo" aria-hidden="true"></i></button>
			<button type="button" class="_button" :aria-label="i18n.ts.emoji" @click="openQuickForm('emoji')"><i class="ti ti-mood-smile" aria-hidden="true"></i></button>
			<button type="button" class="_button" :aria-label="i18n.ts._community.topic" @click="openQuickForm('topic')"><i class="ti ti-hash" aria-hidden="true"></i></button>
		</div>
		<div v-if="featured && homeInterests.length" :class="$style.interests">
			<MkA v-for="item in homeInterests" :key="item.id" class="_nowrap" :to="'/explore#' + categoryHash(item.id)">
				<i :class="categoryIcon(item.icon)" aria-hidden="true"></i> {{ item.name }}
			</MkA>
		</div>
		<div v-if="featured" :class="$style.basis">
			<button type="button" class="_button" :aria-expanded="showBasis" @click="showBasis = !showBasis">
				<i class="ti ti-sparkles" aria-hidden="true"></i>
				{{ labels.feedBasis }}
				<i class="ti" :class="showBasis ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
			</button>
			<button type="button" class="_button" :disabled="recommendations.fetching.value" :aria-label="i18n.ts.reload" @click="recommendations.reload()"><i class="ti ti-refresh" aria-hidden="true"></i></button>
			<div v-if="showBasis" class="_panel _gaps_s">
				<span>{{ labels.feedInfo }}</span>
				<MkSwitch :ariaLabel="labels.tune" :modelValue="personal" :disabled="changing" @update:modelValue="toggleTopics">{{ labels.tune }}
					<template #caption>{{ labels.tuneInfo }}</template>
				</MkSwitch>
				<span v-if="personal && !tuned && !changing">{{ labels.baseline }} · <MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA></span>
				<small v-if="reach.n">{{ i18n.tsx._communityGrowth.reach(reach) }}</small>
			</div>
		</div>
		<MkNotesTimeline v-if="featured" :key="String(withSensitive)" :homeCard="communityHome" :dateSeparators="false" :paginator="recommendations" :withControl="false">
			<template #empty>
				<div v-if="isAvailableBasicTimeline('local')" class="_gaps_s">
					<small>{{ i18n.ts._community.fallbackLocal }}</small>
					<MkStreamingNotesTimeline ref="fallbackEl" :homeCard="communityHome" src="local" groupReplies :withRenotes="false" :withSensitive="withSensitive" :sound="false"/>
				</div>
				<div v-else :class="$style.welcome">
					<p>{{ i18n.ts.noNotes }}</p>
					<MkA to="/explore">{{ i18n.ts._community.discover }}</MkA>
				</div>
			</template>
		</MkNotesTimeline>
		<p v-else-if="isBasicTimeline(src) && !isAvailableBasicTimeline(src)">{{ i18n.ts._disabledTimeline.description }}</p>
		<MkStreamingNotesTimeline
			v-else
			ref="tlComponent"
			:key="src + withRenotes + withReplies + onlyFiles + withSensitive"
			:smartUpdates="src === 'home' || src === 'local'"
			:homeCard="communityHome"
			:class="$style.tl"
			:src="(src.split(':')[0] as (BasicTimelineType | 'list'))"
			:list="src.split(':')[1]"
			:withRenotes="withRenotes"
			:withReplies="withReplies"
			:groupReplies="src === 'local' && !withReplies"
			:withSensitive="withSensitive"
			:onlyFiles="onlyFiles"
			:sound="true"
		>
			<template v-if="src === 'home' && $i?.followingCount === 0" #empty>
				<div class="_panel" :class="$style.welcome">
					<p>{{ i18n.ts._community.emptyFollowing }}</p>
					<MkA to="/explore#users">{{ i18n.ts._communityGrowth.start }}</MkA>
					<button v-if="isAvailableBasicTimeline('local')" class="_textButton" @click="selected = 'local'">{{ i18n.ts._community.local }}</button>
					<MkA to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
				</div>
			</template>
		</MkStreamingNotesTimeline>
		<div v-if="featured && fewPosts" :class="$style.fewPosts">
			<button v-if="isAvailableBasicTimeline('local')" class="_textButton" @click="selected = 'local'">
				{{ i18n.ts._communityLayout.fewPosts }} <i class="ti ti-arrow-right" aria-hidden="true"></i>
			</button>
			<MkA class="_link" to="/explore"><i class="ti ti-message-2" aria-hidden="true"></i> {{ i18n.ts._communityLayout.discussions }}</MkA>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, nextTick, markRaw, watch, inject, provide, useTemplateRef, ref, onMounted, onActivated } from 'vue';
import type { PostFormProps } from '@/types/post-form.js';
import { showMovedDialog } from '@/utility/show-moved-dialog.js';
import type { Tab } from '@/components/global/MkPageHeader.tabs.vue';
import type { MenuItem } from '@/types/menu.js';
import type { BasicTimelineType } from '@/timelines.js';
import type { PageHeaderItem } from '@/types/page-header.js';
import XSeason from './explore.season.vue';
import MkStreamingNotesTimeline from '@/components/MkStreamingNotesTimeline.vue';
import MkPostForm from '@/components/MkPostForm.vue';
import * as os from '@/os.js';
import { store } from '@/store.js';
import { instance } from '@/instance.js';
import { categoryHash, categoryIcon } from '@/utility/interest-directory.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { definePage } from '@/page.js';
import { antennasCache, userListsCache } from '@/cache.js';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import { useRouter } from '@/router.js';
import MkSwitch from '@/components/MkSwitch.vue';
import { provideDiscovery } from '@/composables/use-discovery-exposure.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { localHistory } from '@/utility/community-history.js';
import { balanceRecommendations, canTune } from '@/utility/community-growth.js';
import { Paginator } from '@/utility/paginator.js';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import { deepMerge } from '@/utility/merge.js';
import { resolveTimelineSource, availableBasicTimelines, hasWithReplies, isAvailableBasicTimeline, isBasicTimeline, basicTimelineIconClass } from '@/timelines.js';
import { prefer } from '@/preferences.js';

const props = defineProps<{ initialFeed?: string }>();
const router = useRouter();
const tlComponent = useTemplateRef('tlComponent');

type TimelinePageSrc = BasicTimelineType | `list:${string}`;

const srcWhenNotSignin = ref<'local' | 'global'>(isAvailableBasicTimeline('local') ? 'local' : 'global');
const src = computed<TimelinePageSrc>({
	get: () => {
		const feed = props.initialFeed;
		if ((feed === 'home' || feed === 'local') && isAvailableBasicTimeline(feed)) return feed;
		const saved = $i ? store.r.tl.value.src : srcWhenNotSignin.value;
		return resolveTimelineSource(saved);
	},
	set: (x) => saveSrc(x),
});
// The recommendation tab never replaces the account's stored timeline.
const mobileLayout = inject('communityMobileLayout', ref(false));
const featured = computed(() => !!$i && selectable.value && props.initialFeed === 'featured');
const selectable = computed(() => mobileLayout.value || prefer.r.communityDesktopNavigation.value);
const homeLayout = inject('communityHome', ref(false));
const communityHome = computed(() => !!$i && homeLayout.value);
const labels = i18n.ts._communityGrowth;
const showBasis = ref(false);
const personal = ref(false);
const changing = ref(false);
const tuned = ref(false);
const subscriptions = useTopicSubscriptions(() => featured.value && personal.value);

class Recommendations extends Paginator<'notes/featured'> {
	public override pushItems(items: Parameters<Paginator<'notes/featured'>['pushItems']>[0]) {
		const previous = this.items.value;
		const ids = new Set(previous.map(note => note.id));
		const page = items.filter(note => !ids.has(note.id));
		if (!page.length && previous.length) return;
		const topics = personal.value && !subscriptions.failed.value ? subscriptions.topics.value : [];
		tuned.value = canTune(page, topics);
		const history = tuned.value && $i ? localHistory($i.id, 'views').read() : null;
		const viewed = new Set(history?.enabled ? history.items.map(item => item.value) : []);
		super.pushItems(balanceRecommendations(page, previous, tuned.value ? topics : [], viewed));
	}
}

const recommendations = markRaw(new Recommendations('notes/featured', { limit: 30, params: { community: true } }));
const reach = provideDiscovery(id => featured.value && recommendations.items.value.some(note => note.id === id) ? 'home' : null);

async function toggleTopics(enabled: boolean) {
	changing.value = true;
	personal.value = enabled;
	try {
		if (enabled) await subscriptions.refresh();
		if (featured.value) await recommendations.reload();
	} finally {
		changing.value = false;
	}
}

const homeInterests = computed(() => instance.interestCategories?.filter(item => item.home) ?? []);
const fewPosts = computed(() => {
	const notes = recommendations.items.value;
	return notes.length > 0 && (notes.length < 10 || new Set(notes.slice(0, 10).map(note => note.userId)).size < 5);
});
const selected = computed<TimelinePageSrc | 'featured'>({
	get: () => featured.value ? 'featured' : src.value,
	set: value => {
		if (value !== 'featured') src.value = value;
		const path = router.currentRoute.value.path;
		if (path === '/' || path === '/timeline') {
			router.replace(path, { hash: ['home', 'local', 'featured'].includes(value) ? value : undefined });
		}
	},
});
const fallbackEl = useTemplateRef('fallbackEl');
useReadingPosition(useTemplateRef('rootEl'), () => selected.value, distance => {
	if (!featured.value) return tlComponent.value?.loadOlder(distance);
	if (fallbackEl.value) return fallbackEl.value.loadOlder();
	if (recommendations.canFetchOlder.value && !recommendations.fetchingOlder.value && !recommendations.fetchOlderFailed.value) return recommendations.fetchOlder();
	return undefined;
});

const withRenotes = computed<boolean>({
	get: () => src.value === 'local' ? store.r.plazaFilter.value.withRenotes : store.r.tl.value.filter.withRenotes,
	set: (x) => saveTlFilter('withRenotes', x),
});

// computed内での無限ループを防ぐためのフラグ
const localSocialTLFilterSwitchStore = ref<'withReplies' | 'onlyFiles' | false>(
	store.r.tl.value.filter.withReplies ? 'withReplies' :
	store.r.tl.value.filter.onlyFiles ? 'onlyFiles' :
	false,
);

const withReplies = computed<boolean>({
	get: () => {
		if (src.value === 'local') return store.r.plazaFilter.value.withReplies;
		if (!$i) return false;
		if (src.value === 'social' && localSocialTLFilterSwitchStore.value === 'onlyFiles') {
			return false;
		} else {
			return store.r.tl.value.filter.withReplies;
		}
	},
	set: (x) => saveTlFilter('withReplies', x),
});
const onlyFiles = computed<boolean>({
	get: () => {
		if (src.value === 'local') return store.r.plazaFilter.value.onlyFiles;
		if (src.value === 'social' && localSocialTLFilterSwitchStore.value === 'withReplies') {
			return false;
		} else {
			return store.r.tl.value.filter.onlyFiles;
		}
	},
	set: (x) => saveTlFilter('onlyFiles', x),
});

watch([withReplies, onlyFiles], ([withRepliesTo, onlyFilesTo]) => {
	if (src.value === 'local') return;
	if (withRepliesTo) {
		localSocialTLFilterSwitchStore.value = 'withReplies';
	} else if (onlyFilesTo) {
		localSocialTLFilterSwitchStore.value = 'onlyFiles';
	} else {
		localSocialTLFilterSwitchStore.value = false;
	}
});

const withSensitive = computed<boolean>({
	get: () => store.r.tl.value.filter.withSensitive,
	set: (x) => saveTlFilter('withSensitive', x),
});
provide('inTimeline', true);
provide('tl_withSensitive', withSensitive);

const showFixedPostForm = prefer.model('showFixedPostForm');
// Keep queued attachments alive when a desktop window crosses the mobile breakpoint.
const desktopVisited = ref(!mobileLayout.value);
watch(mobileLayout, mobile => {
	if (!mobile) desktopVisited.value = true;
});
const quickOpen = ref(false);
const quickAction = ref<PostFormProps['initialAction']>();
const quickForm = useTemplateRef('quickForm');
const quickPrompt = useTemplateRef('quickPrompt');

function openQuickForm(action?: PostFormProps['initialAction']) {
	showMovedDialog();
	quickAction.value = action;
	quickOpen.value = true;
}

function finishQuickForm() {
	quickOpen.value = false;
	nextTick(() => quickPrompt.value?.focus({ preventScroll: true }));
}

async function closeQuickForm() {
	const form = quickForm.value;
	if (!form || !await form.canClose() || form !== quickForm.value) return;
	form.abortUploader();
	finishQuickForm();
}

async function chooseList(ev: PointerEvent): Promise<void> {
	const lists = await userListsCache.fetch();
	const items: (MenuItem | undefined)[] = [
		...lists.map(list => ({
			type: 'link' as const,
			text: list.name,
			to: `/timeline/list/${list.id}`,
		})),
		(lists.length === 0 ? undefined : { type: 'divider' }),
		{
			type: 'link' as const,
			icon: 'ti ti-plus',
			text: i18n.ts.createNew,
			to: '/my/lists',
		},
	];
	os.popupMenu(items.filter(i => i != null), ev.currentTarget ?? ev.target);
}

async function chooseAntenna(ev: PointerEvent): Promise<void> {
	const antennas = await antennasCache.fetch();
	const items: (MenuItem | undefined)[] = [
		...antennas.map(antenna => ({
			type: 'link' as const,
			text: antenna.name,
			indicate: antenna.hasUnreadNote,
			to: `/timeline/antenna/${antenna.id}`,
		})),
		(antennas.length === 0 ? undefined : { type: 'divider' }),
		{
			type: 'link' as const,
			icon: 'ti ti-plus',
			text: i18n.ts.createNew,
			to: '/my/antennas',
		},
	];
	os.popupMenu(items.filter(i => i != null), ev.currentTarget ?? ev.target);
}

function saveSrc(newSrc: TimelinePageSrc): void {
	const out = deepMerge({ src: newSrc }, store.s.tl);

	if (newSrc.startsWith('userList:')) {
		const id = newSrc.substring('userList:'.length);
		out.userList = prefer.r.pinnedUserLists.value.find(l => l.id === id) ?? null;
	}

	store.set('tl', out);
	if (['local', 'global'].includes(newSrc)) {
		srcWhenNotSignin.value = newSrc as 'local' | 'global';
	}
}

function saveTlFilter(key: keyof typeof store.s.tl.filter, newValue: boolean) {
	if (src.value === 'local' && key !== 'withSensitive') {
		store.set('plazaFilter', { ...store.s.plazaFilter, [key]: newValue });
		return;
	}
	if (key !== 'withReplies' || $i) {
		const out = deepMerge({ filter: { [key]: newValue } }, store.s.tl);
		store.set('tl', out);
	}
}

function switchTlIfNeeded() {
	if (isBasicTimeline(src.value) && !isAvailableBasicTimeline(src.value)) {
		const fallback = availableBasicTimelines()[0];
		if (fallback) src.value = fallback;
	}
}

onMounted(() => {
	switchTlIfNeeded();
});
onActivated(() => {
	switchTlIfNeeded();
});

const headerActions = computed<PageHeaderItem[]>(() => {
	const search = {
		icon: 'ti ti-search',
		text: i18n.ts.search,
		handler: () => router.push('/search'),
	};
	const options: PageHeaderItem = {
		icon: communityHome.value ? 'ti ti-adjustments-horizontal' : 'ti ti-dots',
		text: i18n.ts.options,
		handler: ev => os.popupMenu(timelineOptions(), ev.currentTarget ?? ev.target),
	};
	if (!communityHome.value) return [search, options];
	return mobileLayout.value ? [search] : [options];
});

function timelineOptions(): MenuItem[] {
	const fixedOption: MenuItem[] = mobileLayout.value ? [] : [{
		type: 'switch',
		text: i18n.ts.showFixedPostForm,
		ref: showFixedPostForm,
	}];
	if (featured.value) return [{
		icon: 'ti ti-refresh',
		text: i18n.ts.reload,
		action: () => { void recommendations.reload(); },
	}, ...fixedOption];

	const menuItems: MenuItem[] = [{
		icon: 'ti ti-refresh',
		text: i18n.ts.reload,
		action: () => { tlComponent.value?.reloadTimeline(); },
	}];

	menuItems.push({
		type: 'switch',
		icon: 'ti ti-repeat',
		text: src.value === 'local' ? i18n.ts._communityContent.plazaRenotes : i18n.ts.showRenotes,
		ref: withRenotes,
	});

	if (isBasicTimeline(src.value) && hasWithReplies(src.value)) {
		menuItems.push({
			type: 'switch',
			icon: 'ti ti-messages',
			text: src.value === 'local' ? i18n.ts._communityContent.plazaReplies : i18n.ts.showRepliesToOthersInTimeline,
			ref: withReplies,
			disabled: onlyFiles,
		});
	}

	menuItems.push({
		type: 'switch',
		icon: 'ti ti-eye-exclamation',
		text: i18n.ts.withSensitive,
		ref: withSensitive,
	}, {
		type: 'switch',
		icon: 'ti ti-photo',
		text: i18n.ts.fileAttachedOnly,
		ref: onlyFiles,
		disabled: isBasicTimeline(src.value) && hasWithReplies(src.value) ? withReplies : false,
	});
	if (fixedOption.length) menuItems.push({ type: 'divider' }, ...fixedOption);
	const current = src.value;
	if (communityHome.value && isBasicTimeline(current)) {
		menuItems.push({
			icon: 'ti ti-info-circle',
			text: i18n.ts.tip,
			action: () => os.alert({ title: i18n.ts._timelines[current], text: i18n.ts._timelineDescription[current] }),
		});
	}
	return menuItems;
}

const headerTabs = computed(() => selectable.value ? communityTabs.value : headerTabsForMenu.value);
const headerTabsForMenu = computed(() => [...(prefer.r.pinnedUserLists.value.map(l => ({
	key: 'list:' + l.id,
	title: l.name,
	icon: 'ti ti-list',
	iconOnly: true,
}))), ...availableBasicTimelines().map(tl => ({
	key: tl,
	title: i18n.ts._timelines[tl],
	icon: basicTimelineIconClass(tl),
	iconOnly: true,
})), {
	icon: 'ti ti-list',
	title: i18n.ts.lists,
	iconOnly: true,
	onClick: chooseList,
}, {
	icon: 'ti ti-antenna',
	title: i18n.ts.antennas,
	iconOnly: true,
	onClick: chooseAntenna,
}] as Tab[]);

const communityTabs = computed(() => {
	const tabs: Tab[] = [];
	if (isAvailableBasicTimeline('home')) tabs.push({ key: 'home', title: i18n.ts._community.following });
	tabs.push({ key: 'featured', title: i18n.ts._community.recommended });
	if (isAvailableBasicTimeline('local')) tabs.push({ key: 'local', title: i18n.ts._community.local });
	const extra = headerTabsForMenu.value.find(t => t.key === src.value);
	if (extra && !tabs.some(t => t.key === extra.key)) tabs.push({ key: extra.key, title: extra.title });
	return [...tabs, { title: i18n.ts.more, dropdown: true, onClick: openTimelineMenu }] as Tab[];
});

function openTimelineMenu(ev: PointerEvent) {
	const items = headerTabsForMenu.value.filter(t => !['home', 'local'].includes(t.key)).map((t): MenuItem => ({
		text: t.title,
		icon: t.icon,
		active: t.key === selected.value,
		action: t.onClick ?? (() => { selected.value = t.key as TimelinePageSrc; }),
	}));
	if (mobileLayout.value) items.push({ type: 'divider' }, ...timelineOptions());
	os.popupMenu(items, ev.currentTarget ?? ev.target);
}

const headerTabsWhenNotLogin = computed(() => [...availableBasicTimelines().map(tl => ({
	key: tl,
	title: i18n.ts._timelines[tl],
	icon: basicTimelineIconClass(tl),
	iconOnly: true,
}))] as Tab[]);

definePage(() => ({
	title: i18n.ts.timeline,
	icon: isBasicTimeline(src.value) ? basicTimelineIconClass(src.value) : 'ti ti-home',
}));
</script>

<style lang="scss" module>
.basis {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	font-size: 13px;
	line-height: 1.6;

	button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
		padding-inline: 10px;
		font-weight: 600;

		i:first-child {
			color: var(--MI_THEME-accent);
			font-size: 17px;
		}
	}

	> div {
		width: 100%;
		padding: 16px;
		margin-bottom: var(--home-gap, 12px);
	}
}

.interests {
	display: flex;
	overflow-x: auto;
	gap: 16px;
	padding-inline: 8px;
	margin-bottom: var(--home-gap);

	a { flex: none; line-height: 44px; max-width: 75%; }
	i { color: var(--MI_THEME-accent); }
}

.fewPosts {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	column-gap: 20px;

	> * {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 44px;
	}
}

.welcome {
	padding: 24px;
	text-align: center;
	line-height: 1.6;

	a {
		display: inline-block;
		padding: 10px 16px;
		margin: 4px;
		background: var(--MI_THEME-accentedBg);
		border-radius: 999px;
	}
}

.new {
	position: sticky;
	top: calc(var(--MI-stickyTop, 0px) + 16px);
	z-index: 1000;
	width: 100%;
	margin: calc(-0.675em - 8px) 0;

	&:first-child {
		margin-top: calc(-0.675em - 8px - var(--MI-margin));
	}
}

.newButton {
	display: block;
	margin: var(--MI-margin) auto 0 auto;
	padding: 8px 16px;
	border-radius: 32px;
}

.postForm {
	border-radius: var(--MI-radius);
}

.tl {
	background: var(--MI_THEME-bg);
	border-radius: var(--MI-radius);
	overflow: clip;
}

.feed {
	--home-gap: 16px;
	--MI_SPACER-max: 0px;
	--MI_SPACER-min: 0px;
	padding-block: var(--home-gap);

	@media (max-width: 600px) {
		--home-gap: 12px;
		--MI_SPACER-max: 10px;
		--MI_SPACER-min: 10px;
	}
}

.quickForm {
	margin-bottom: var(--home-gap);
	box-shadow: var(--home-shadow);
}

.compose {
	display: flex;
	align-items: center;
	padding: 0 12px 0 22px;
	min-height: 70px;
	margin-bottom: var(--home-gap);
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	box-shadow: var(--home-shadow);

	button {
		min-width: 38px;
		min-height: 44px;
		font-size: 18px;
		border-radius: var(--MI-radius);

		&:hover, &:focus-visible {
			color: var(--MI_THEME-accent);
		}
	}

	.prompt {
		display: flex;
		align-items: center;
		gap: 16px;
		flex: 1;
		font-size: 1rem;
	}

	.avatar {
		flex: none;
		width: 38px;
		height: 38px;
	}
}
</style>
