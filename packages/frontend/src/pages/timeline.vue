<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="selected" :actions="headerActions" :tabs="$i ? headerTabs : headerTabsWhenNotLogin" :swipable="true" :displayMyAvatar="!communityHome || mobileLayout" :communityHome="communityHome" :canOmitTitle="true">
	<div ref="rootEl" class="_spacer" :class="{ [$style.feed]: communityHome }" :style="{ '--MI_SPACER-w': communityHome ? 'var(--home-width)' : '760px' }">
		<XAnnouncements v-if="$i" home/>
		<div v-if="published && communityHome && !featured" class="_panel" :class="[$style.tip, $style.receipt]" role="status">
			<i class="ti ti-circle-check" aria-hidden="true"></i>
			<div>
				<strong>{{ weekLabels.published }}</strong>
				<MkA class="_link" :to="published">{{ weekLabels.openPost }}</MkA>
				<MkA v-if="publishedTopic" class="_link _nowrap" :class="$style.activity" :to="topicPath(publishedTopic)">#{{ publishedTopic }} · {{ i18n.ts._communityContent.discussion }}</MkA>
				<MkA v-else-if="!privatePost" :class="$style.activity" to="/my/messages?tab=interactions">{{ weekLabels.findActivity }}</MkA>
			</div>
			<button type="button" class="_button" :aria-label="i18n.ts.close" @click="published = ''"><i class="ti ti-x" aria-hidden="true"></i></button>
		</div>
		<div v-else-if="tip && communityHome && src === 'local' && !featured" :class="$style.tip" class="_panel">
			<i class="ti ti-bulb" aria-hidden="true"></i>
			<span>{{ i18n.ts._communityLayout.interactionTip }}</span>
			<button type="button" class="_button" :aria-label="i18n.ts.close" @click="dismissTip"><i class="ti ti-x" aria-hidden="true"></i></button>
		</div>
		<div v-else-if="communityHome && src === 'local' && !featured && recentTopics.length" class="_panel" :class="$style.tip">
			<i class="ti ti-hash" aria-hidden="true"></i>
			<div :class="$style.daily">
				<strong>{{ weekLabels.yourTopics }}</strong>
				<MkA v-for="tag in recentTopics" :key="tag" class="_link _nowrap" :to="topicPath(tag)">#{{ tag }}</MkA>
			</div>
			<button type="button" class="_button" :aria-label="i18n.ts.close" @click="closeTopics"><i class="ti ti-x" aria-hidden="true"></i></button>
		</div>
		<XSeason v-if="!$i" style="margin-bottom: var(--MI-margin);"/>
		<MkTip v-if="!communityHome && !featured && isBasicTimeline(src)" :k="`tl.${src}`" style="margin-bottom: var(--MI-margin);">
			{{ i18n.ts._timelineDescription[src] }}
		</MkTip>
		<MkPostForm v-if="!communityHome && showFixedPostForm && desktopVisited && $i" v-show="!mobileLayout" :autofocus="false" :class="$style.postForm" class="_panel" fixed style="margin-bottom: var(--MI-margin);"/>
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
		<XArt v-if="featured && communityHome" :interests="personal ? subscriptions.topics.value : []" :notes="recommendations.items.value"/>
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
			<template v-if="communityHome && src === 'local' && !onlyFiles" #afterFirst="{ notes }">
				<XArt :notes="notes"/>
				<XPlazaDiscussion v-if="$i && editorialRun(notes)" :notes="notes"/>
			</template>
			<template v-if="suggestPeople" #empty><XWelcome/></template>
			<template v-else-if="src === 'home' && $i?.followingCount === 0" #empty>
				<div class="_panel" :class="$style.welcome">
					<p>{{ i18n.ts._community.emptyFollowing }}</p>
					<MkA to="/explore#users">{{ i18n.ts._communityGrowth.start }}</MkA>
					<button v-if="isAvailableBasicTimeline('local')" class="_textButton" @click="selected = 'local'">{{ i18n.ts._community.local }}</button>
					<MkA to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
				</div>
			</template>
			<template v-else-if="communityHome && src === 'home'" #empty>
				<MkResult type="empty" :text="i18n.ts.noNotes">
					<MkA class="_link" to="/explore#users">{{ i18n.ts._communityGrowth.start }}</MkA> ·
					<MkA class="_link" to="/explore">{{ i18n.ts._community.recommended }}</MkA>
				</MkResult>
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
import XPlazaDiscussion from './plaza-discussion.vue';
import { editorialRun } from '@/utility/discussion-picks.js';
import XArt from './gallery/discovery.vue';
import { nextTick, defineAsyncComponent, computed, markRaw, watch, inject, provide, useTemplateRef, ref, onMounted, onActivated, onDeactivated } from 'vue';
import type { Tab } from '@/components/global/MkPageHeader.tabs.vue';
import type { MenuItem } from '@/types/menu.js';
import type { BasicTimelineType } from '@/timelines.js';
import type { PageHeaderItem } from '@/types/page-header.js';
import XAnnouncements from '@/ui/_common_/announcements.vue';
import XSeason from './explore.season.vue';
import MkStreamingNotesTimeline from '@/components/MkStreamingNotesTimeline.vue';
import MkPostForm from '@/components/MkPostForm.vue';
import * as os from '@/os.js';
import { store } from '@/store.js';
import { instance } from '@/instance.js';
import { categoryHash, categoryIcon } from '@/utility/interest-directory.js';
import { i18n } from '@/i18n.js';
import { notePage } from '@@/js/note.js';
import { canGuide, dailyTopics, finishGuide, receiptTopic, weekDay } from '@/utility/first-week.js';
import { discussionPreferences } from '@/utility/discussion-selection.js';
import { topicPath } from '@/utility/community-topics.js';
import { $i, notesCount } from '@/i.js';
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
import { useGlobalEvent } from '@/events.js';
import { miLocalStorage } from '@/local-storage.js';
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
		if (communityHome.value) return isAvailableBasicTimeline('local') ? 'local' : 'home';
		const saved = $i ? store.r.tl.value.src : srcWhenNotSignin.value;
		return resolveTimelineSource(saved);
	},
	set: (x) => saveSrc(x),
});
// The recommendation tab never replaces the account's stored timeline.
const mobileLayout = inject('communityMobileLayout', ref(false));
const openSearch = inject('openCommunitySearch', () => router.push('/search'));
const sidebarSearch = inject('communitySidebarSearch', ref(false));
const featured = computed(() => !!$i && selectable.value && props.initialFeed === 'featured');
const selectable = computed(() => mobileLayout.value || prefer.r.communityDesktopNavigation.value);
const homeLayout = inject('communityHome', ref(false));
const communityHome = computed(() => !!$i && homeLayout.value);
const XWelcome = defineAsyncComponent(() => import('./timeline.welcome.vue'));
const suggestPeople = computed(() => communityHome.value && src.value === 'home' && $i?.followingCount === 0);
const tipKey = `interactionTip:${$i?.id}` as const;
const tip = ref(false);
if ($i && weekDay($i) >= 0 && !$i.notesCount) {
	try {
		tip.value = !miLocalStorage.getItem(tipKey);
	} catch { /* Storage unavailable. */ }
}

function dismissTip() {
	if (!tip.value) return;
	tip.value = false;
	try {
		miLocalStorage.setItem(tipKey, '1');
	} catch { /* Keep dismissed for this visit. */ }
}

useGlobalEvent('myReactionChanged', (_, reaction) => {
	if (reaction) dismissTip();
});
const weekLabels = i18n.ts._communityLayout;
const published = ref('');
const privatePost = ref(false);
const publishedTopic = ref<string | null>(null);
let activeTimeline = true;
onDeactivated(() => {
	activeTimeline = false;
	published.value = '';
});
const showTopics = ref(!tip.value && canGuide($i, 'topics'));
const day = ref(weekDay($i));
const choices = ref(discussionPreferences());
const recentTopics = computed(() => choices.value.personalize && showTopics.value
	? dailyTopics(subscriptions.topics.value, choices.value.hidden, day.value) : []);

function closeTopics() {
	showTopics.value = false;
	if ($i) finishGuide($i, 'topics');
}

useGlobalEvent('notePosted', note => {
	if (!$i || !note || note.userId !== $i.id) return;
	dismissTip();
	if (!activeTimeline || !communityHome.value || featured.value || notesCount !== 0 || note.replyId || note.renoteId || note.channelId || !canGuide($i, 'published')) return;
	privatePost.value = note.visibility === 'specified';
	const prefs = discussionPreferences();
	publishedTopic.value = prefs.personalize ? receiptTopic(note, prefs.hidden) : null;
	showTopics.value = false;
	published.value = notePage(note);
	void nextTick(() => {
		if ($i && activeTimeline && published.value && !featured.value) finishGuide($i, 'published');
	});
});
useGlobalEvent('noteDeleted', id => {
	if (published.value === notePage({ id })) published.value = '';
});

const labels = i18n.ts._communityGrowth;
const showBasis = ref(false);
const personal = ref(false);
const changing = ref(false);
const tuned = ref(false);
const subscriptions = useTopicSubscriptions(() => featured.value ? personal.value : communityHome.value && day.value >= 0 && showTopics.value && choices.value.personalize);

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
		// A saved media-only filter must not hide text posts once the menu is gone.
		if (communityHome.value) return false;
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
	activeTimeline = true;
	day.value = weekDay($i);
	choices.value = discussionPreferences();
	if (day.value < 0) tip.value = false;
	if (!canGuide($i, 'topics')) showTopics.value = false;
	switchTlIfNeeded();
});

const headerActions = computed<PageHeaderItem[]>(() => {
	const search = {
		icon: 'ti ti-search',
		text: i18n.ts.search,
		handler: () => mobileLayout.value && communityHome.value ? openSearch() : router.push('/search'),
	};
	if (communityHome.value) return sidebarSearch.value ? [] : [search];
	const options: PageHeaderItem = {
		icon: 'ti ti-dots',
		text: i18n.ts.options,
		handler: ev => os.popupMenu(timelineOptions(), ev.currentTarget ?? ev.target),
	};
	return [search, options];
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
	if (isAvailableBasicTimeline('local')) tabs.push({ key: 'local', title: i18n.ts._community.local });
	if (isAvailableBasicTimeline('home')) tabs.push({ key: 'home', title: i18n.ts._community.following });
	return tabs;
});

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

.tip.receipt {
	padding-block: 10px;
	> div { min-width: 0; }
}

.activity {
	display: block;
	margin-top: 3px;
	font-size: 0.95em;
}

.daily {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	min-width: 0;
	column-gap: 12px;
	a { max-width: 100%; line-height: 2.4; }
}

.tip {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-bottom: var(--home-gap);
	padding: 4px 4px 4px 14px;
	font-size: 0.9em;
	line-height: 1.5;

	> div:not(.daily) strong + a { margin-inline-start: 12px; }
	> i { color: var(--MI_THEME-accent); font-size: 1.25em; }
	button { margin-left: auto; flex: none; width: 40px; height: 40px; }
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
</style>
