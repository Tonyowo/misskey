<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<component :is="!visitorPreview && prefer.s.enablePullToRefresh ? MkPullToRefresh : 'div'" :refresher="refreshByPull">
	<MkLoading v-if="paginator.fetching.value && !paginator.items.value.length" :class="{ [$style.status]: visitorPreview }"/>

	<MkError v-else-if="paginator.error.value" :class="{ [$style.status]: visitorPreview }" @retry="paginator.init()"/>

	<div v-else-if="!visibleNotes.length && !paginator.canFetchOlder.value && queued === 0" key="_empty_" :class="{ [$style.status]: visitorPreview }">
		<slot name="empty"><MkResult type="empty" :text="i18n.ts.noNotes"/></slot>
	</div>

	<div v-else ref="rootEl">
		<div v-if="queued > 0" :class="[$style.new, { [$style.floating]: smartUpdates }]">
			<div v-if="!smartUpdates" :class="$style.newBg1"></div>
			<div v-if="!smartUpdates" :class="$style.newBg2"></div>
			<button type="button" class="_button" :class="$style.newButton" @click="releaseQueue()">
				<i class="ti ti-arrow-up" aria-hidden="true"></i> {{ i18n.ts.newNote }}
				<span v-if="smartUpdates" aria-live="polite">{{ queued > 99 ? '99+' : queued }}</span>
			</button>
		</div>
		<section v-if="highlights.length" class="_panel" :class="$style.digest">
			<header>
				<button type="button" class="_button" :aria-expanded="expanded" @click="expanded = !expanded">
					<i class="ti ti-history" aria-hidden="true"></i>
					<strong>{{ labels.catchUp }}</strong>
					<i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
				</button>
				<button v-if="anchor" type="button" class="_textButton" @click="resumeReading">{{ labels.jumpBack }}</button>
				<button type="button" class="_button" :aria-label="i18n.ts.close" @click="dismissDigest"><i class="ti ti-x" aria-hidden="true"></i></button>
			</header>
			<template v-if="expanded">
				<small>{{ labels.catchUpHint }}</small>
				<MkA v-for="note in highlights" :key="note.id" :to="'/notes/' + note.id" :class="$style.highlight">
					<MkAvatar :user="note.user" linkDisabled :class="$style.thumb"/>
					<span class="_nowrap">{{ getNoteSummary(note).replace(/\s+/gu, ' ') }}</span>
					<span :class="$style.replies"><i class="ti ti-message-circle" aria-hidden="true"></i> {{ note.repliesCount }}</span>
				</MkA>
			</template>
		</section>

		<component
			:is="prefer.s.animation ? TransitionGroup : 'div'"
			:class="[$style.notes, { [$style.home]: homeCard }]"
			:enterActiveClass="$style.transition_x_enterActive"
			:leaveActiveClass="$style.transition_x_leaveActive"
			:enterFromClass="$style.transition_x_enterFrom"
			:leaveToClass="$style.transition_x_leaveTo"
			:moveClass="$style.transition_x_move"
			tag="div"
		>
			<template v-for="(note, i) in visibleNotes" :key="note.id">
				<div v-if="i > 0 && isSeparatorNeeded(visibleNotes[i - 1].createdAt, note.createdAt)" :data-scroll-anchor="note.id">
					<div :class="$style.date">
						{{ getDateText(new Date(note.createdAt)) }}
					</div>
					<MkTimelineItem :class="$style.note" :note="note" :visitorPreview="visitorPreview" :homeCard="homeCard" :withHardMute="true" :groupReplies="groupReplies" :discussion="discussions.get(note.id)"/>
				</div>
				<div v-else-if="note._shouldInsertAd_" :data-scroll-anchor="note.id">
					<MkTimelineItem :class="$style.note" :note="note" :visitorPreview="visitorPreview" :homeCard="homeCard" :withHardMute="true" :groupReplies="groupReplies" :discussion="discussions.get(note.id)"/>
					<div :class="$style.ad">
						<MkAd :preferForms="['horizontal', 'horizontal-big']"/>
					</div>
				</div>
				<MkTimelineItem v-else :class="$style.note" :note="note" :visitorPreview="visitorPreview" :homeCard="homeCard" :withHardMute="true" :groupReplies="groupReplies" :discussion="discussions.get(note.id)" :data-scroll-anchor="note.id"/>
				<slot v-if="i === 0" name="afterFirst" :notes="visibleNotes"/>
			</template>
		</component>
		<button v-if="!visitorPreview" v-show="paginator.canFetchOlder.value" key="_more_" v-appear="prefer.s.enableInfiniteScroll && !paginator.fetchOlderFailed.value ? loadOnAppear : null" type="button" :disabled="paginator.fetchingOlder.value" class="_button" :class="$style.more" @click="paginator.fetchOlder">
			<div v-if="!paginator.fetchingOlder.value">{{ paginator.fetchOlderFailed.value ? i18n.ts._viewFeedback.retryPage : i18n.ts.loadMore }}</div>
			<MkLoading v-else :inline="true"/>
		</button>
		<slot v-if="!paginator.canFetchOlder.value" name="after"/>
	</div>
</component>
</template>

<script lang="ts" setup>
import { computed, watch, onUnmounted, onActivated, onDeactivated, provide, useTemplateRef, TransitionGroup, onMounted, shallowRef, ref, markRaw } from 'vue';
import * as Misskey from 'misskey-js';
import { useInterval } from '@@/js/use-interval.js';
import { scrollToTop } from '@@/js/scroll.js';
import type { BasicTimelineType } from '@/timelines.js';
import type { SoundStore } from '@/preferences/def.js';
import type { IPaginator, MisskeyEntity } from '@/utility/paginator.js';
import MkPullToRefresh from '@/components/MkPullToRefresh.vue';
import { toast } from '@/utility/feedback.js';
import { useLiveFeed } from '@/composables/use-live-feed.js';
import { getScrollContainer } from '@@/js/scroll.js';
import { getNoteSummary } from '@/utility/get-note-summary.js';
import { provideDiscovery } from '@/composables/use-discovery-exposure.js';
import { useEventVisibility } from '@/composables/use-event-visibility.js';
import { canRemember, viewedPosts } from '@/utility/community-history.js';
import { catchUp } from '@/utility/discussion-picks.js';
import { discussionPreferences } from '@/utility/discussion-selection.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { dismissCatchUp, feedState, provideFeedUpdates } from '@/composables/use-feed-updates.js';
import { useStream } from '@/stream.js';
import * as sound from '@/utility/sound.js';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import MkTimelineItem from '@/components/MkTimelineItem.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { DI } from '@/di.js';
import { globalEvents, useGlobalEvent } from '@/events.js';
import { isSeparatorNeeded, getDateText } from '@/utility/timeline-date-separate.js';
import { Paginator } from '@/utility/paginator.js';

const props = withDefaults(defineProps<{
	src: BasicTimelineType | 'mentions' | 'directs' | 'list' | 'antenna' | 'channel' | 'role';
	list?: string;
	antenna?: string;
	channel?: string;
	role?: string;
	sound?: boolean;
	customSound?: SoundStore | null;
	withRenotes?: boolean;
	withReplies?: boolean;
	groupReplies?: boolean;
	smartUpdates?: boolean;
	visitorPreview?: boolean;
	homeCard?: boolean;
	withSensitive?: boolean;
	onlyFiles?: boolean;
}>(), {
	withRenotes: true,
	withReplies: false,
	withSensitive: true,
	onlyFiles: false,
	sound: false,
	customSound: null,
});

provide('inTimeline', true);
provide('tl_withSensitive', computed(() => props.withSensitive));
provide(DI.inChannel, computed(() => props.src === 'channel' ? props.channel ?? null : null));

let paginator: IPaginator<Misskey.entities.Note>;

if (props.src === 'antenna') {
	paginator = markRaw(new Paginator('antennas/notes', {
		computedParams: computed(() => ({
			antennaId: props.antenna!,
		})),
		useShallowRef: true,
	}));
} else if (props.src === 'home') {
	paginator = markRaw(new Paginator('notes/timeline', {
		computedParams: computed(() => ({
			withRenotes: props.withRenotes,
			withFiles: props.onlyFiles ? true : undefined,
		})),
		useShallowRef: true,
	}));
} else if (props.src === 'local') {
	paginator = markRaw(new Paginator('notes/local-timeline', {
		computedParams: computed(() => ({
			groupReplies: props.groupReplies,
			withRenotes: props.withRenotes,
			withReplies: props.withReplies,
			withFiles: props.onlyFiles ? true : undefined,
		})),
		useShallowRef: true,
	}));
} else if (props.src === 'social') {
	paginator = markRaw(new Paginator('notes/hybrid-timeline', {
		computedParams: computed(() => ({
			withRenotes: props.withRenotes,
			withReplies: props.withReplies,
			withFiles: props.onlyFiles ? true : undefined,
		})),
		useShallowRef: true,
	}));
} else if (props.src === 'global') {
	paginator = markRaw(new Paginator('notes/global-timeline', {
		computedParams: computed(() => ({
			withRenotes: props.withRenotes,
			withFiles: props.onlyFiles ? true : undefined,
		})),
		useShallowRef: true,
	}));
} else if (props.src === 'mentions') {
	paginator = markRaw(new Paginator('notes/mentions', {
		useShallowRef: true,
	}));
} else if (props.src === 'directs') {
	paginator = markRaw(new Paginator('notes/mentions', {
		params: {
			visibility: 'specified',
		},
		useShallowRef: true,
	}));
} else if (props.src === 'list') {
	paginator = markRaw(new Paginator('notes/user-list-timeline', {
		computedParams: computed(() => ({
			withRenotes: props.withRenotes,
			withFiles: props.onlyFiles ? true : undefined,
			listId: props.list!,
		})),
		useShallowRef: true,
	}));
} else if (props.src === 'channel') {
	paginator = markRaw(new Paginator('channels/timeline', {
		computedParams: computed(() => ({
			channelId: props.channel!,
		})),
		useShallowRef: true,
	}));
} else if (props.src === 'role') {
	paginator = markRaw(new Paginator('roles/notes', {
		computedParams: computed(() => ({
			roleId: props.role!,
		})),
		useShallowRef: true,
	}));
} else {
	throw new Error('Unrecognized timeline type: ' + props.src);
}

// Keep the unfiltered rows as pagination cursors, including on completely filtered pages.
function inScope(note: Misskey.entities.Note) {
	if (!props.homeCard || !$i || props.visitorPreview) return true;
	return props.src !== 'home' || (note.userId !== $i.id && !note.channelId);
}

const queued = computed(() => paginator.countQueued?.(inScope) ?? paginator.queuedAheadItemsCount.value);
const visibleNotes = computed(() => paginator.items.value.filter(inScope));
// Bound automatic lookahead when the first page contains only excluded authors.
let lookahead = 0;
watch([visibleNotes, paginator.fetching, paginator.fetchingOlder, paginator.canFetchOlder], ([rows, loading, older, more]) => {
	if (loading) lookahead = 0;
	if (loading || older || !more || rows.length || !props.homeCard || !paginator.items.value.length ||
		paginator.fetchOlderFailed.value || lookahead >= 3 || !rootEl.value?.isConnected) return;
	lookahead++;
	void paginator.fetchOlder();
}, { flush: 'post' });

onMounted(() => {
	// A partial cache can stop before the previous reading position on small screens.
	const visit = $i && props.src === 'home' && props.homeCard ? feedState($i.id)?.followedAt : undefined;
	const returning = visit && Date.now() - visit >= 12 * 3600000 && discussionPreferences().personalize;
	paginator.init({ allowPartial: !returning });

	if (paginator.computedParams) {
		watch(paginator.computedParams, () => {
			paginator.reload();
		}, { immediate: false, deep: true });
	}
});

const rootEl = useTemplateRef('rootEl');

// Only remember recent replies to posts already loaded in this plaza.
// They update a single link, never the timeline cursor or new-post queue.
const recentReplies = ref(new Map<string, string>());
const discussions = computed(() => {
	const grouped = new Map<string, { count: number; latest: string }>();
	for (const [id, parentId] of recentReplies.value) {
		grouped.set(parentId, { count: (grouped.get(parentId)?.count ?? 0) + 1, latest: id });
	}
	return grouped;
});

function onDiscussion({ id, parentId }: { id: string; parentId: string }) {
	if (!paginator.items.value.some(note => note.id === parentId)) return;
	const recent = recentReplies.value;
	recent.set(id, parentId);
	if (recent.size > 100) recent.delete(recent.keys().next().value!);
}

let adInsertionCounter = 0;

const MIN_POLLING_INTERVAL = 1000 * 10;
const POLLING_INTERVAL =
	prefer.s.pollingInterval === 1 ? MIN_POLLING_INTERVAL * 1.5 * 1.5 :
	prefer.s.pollingInterval === 2 ? MIN_POLLING_INTERVAL * 1.5 :
	prefer.s.pollingInterval === 3 ? MIN_POLLING_INTERVAL :
	MIN_POLLING_INTERVAL;

if (!props.visitorPreview && !store.s.realtimeMode && !props.smartUpdates) {
	// TODO: 先頭のノートの作成日時が1日以上前であれば流速が遅いTLと見做してインターバルを通常より延ばす
	useInterval(async () => {
		paginator.fetchNewer({
			toQueue: true,
		});
	}, POLLING_INTERVAL, {
		immediate: false,
		afterMounted: true,
	});

	useGlobalEvent('notePosted', (note) => {
		paginator.fetchNewer({
			toQueue: true,
		});
	});
}

const labels = i18n.ts._communityLayout;
const expanded = ref(true);
const digestIds = shallowRef<string[]>([]);
const previous = ref<string>();
const allowed = props.src === 'home' && props.homeCard ? useEventVisibility() : null;

function eligible(note: Misskey.entities.Note) {
	return note.userId !== $i?.id && !note.renoteId && !note.replyId && !note.user.host && !note.channelId &&
		canRemember(note) && !note.tags?.some(tag => parseEpisode(tag)) && allowed?.(note);
}

const highlights = computed(() => digestIds.value.flatMap(id => {
	const note = paginator.items.value.find(item => item.id === id);
	return note && eligible(note) ? [note] : [];
}));
const anchor = computed(() => paginator.items.value.find(note => note.id === previous.value && eligible(note)));

function dismissDigest() {
	digestIds.value = [];
	if ($i) dismissCatchUp($i.id);
}

function resumeReading() {
	if (!anchor.value) return;
	const target = Array.from(rootEl.value?.querySelectorAll<HTMLElement>('[data-scroll-anchor]') ?? [])
		.find(el => el.dataset.scrollAnchor === anchor.value?.id);
	target?.scrollIntoView({ block: 'center' });
	target?.querySelector('article')?.focus({ preventScroll: true });
}

if (props.homeCard && props.src === 'local' && $i && !props.visitorPreview) provideDiscovery(() => 'plaza');

if (props.src === 'home') {
	if ($i && props.homeCard) {
		const user = $i.id;
		provideFeedUpdates(user, true);
		// Freeze the selection while the reader scrolls, including when new posts stream in.
		watch(paginator.fetching, loading => {
			if (loading) return;
			const items = paginator.items.value;
			const state = feedState(user);
			const prefs = discussionPreferences();
			if (!state?.followedAt || !prefs.personalize || (getScrollContainer(rootEl.value)?.scrollTop ?? 0) > 2) return;
			previous.value = state.anchor;
			digestIds.value = catchUp(items.slice(0, 30).filter(eligible), state.followedAt, viewedPosts(user), prefs.hidden)
				.map(note => note.id);
		}, { once: true });
		onActivated(() => {
			if (!digestIds.value.length) return;
			const prefs = discussionPreferences();
			const state = feedState(user);
			if (!state?.followedAt || !prefs.personalize) {
				digestIds.value = [];
				previous.value = undefined;
				return;
			}
			const viewed = viewedPosts(user);
			digestIds.value = highlights.value.filter(note => !viewed.has(note.id) && !note.tags?.some(tag => prefs.hidden.includes(tag))).map(note => note.id);
			if (previous.value && !state.ids.includes(previous.value)) previous.value = undefined;
		});
		useGlobalEvent('noteUpdated', note => {
			digestIds.value = digestIds.value.filter(id => id !== note.id);
		});
		useGlobalEvent('authorExcluded', id => {
			digestIds.value = highlights.value.filter(note => note.userId !== id).map(note => note.id);
		});
	}
	const active = ref(true);
	const followChanged = ref(false);
	onDeactivated(() => { active.value = false; });
	onActivated(() => {
		if (!active.value && !store.s.realtimeMode) followChanged.value = true;
		active.value = true;
	});
	useGlobalEvent('followConfirmed', () => { followChanged.value = true; });
	watch([active, followChanged, paginator.fetching], () => {
		if (!active.value || !followChanged.value || paginator.fetching.value) return;
		followChanged.value = false;
		if (!queued.value && paginator.items.value.every(note => note.userId === $i?.id)) void reloadTimeline();
	});
}

useGlobalEvent('noteDeleted', (noteId) => {
	recentReplies.value.delete(noteId);
	paginator.removeItem(noteId);
});

useGlobalEvent('noteRemovedFromAntenna', (antennaId, noteId) => {
	if (props.src === 'antenna' && props.antenna === antennaId) {
		paginator.removeItem(noteId);
	}
});

function releaseQueue() {
	paginator.releaseQueue(props.smartUpdates);
	scrollToTop(rootEl.value!);
}

function prepend(note: Misskey.entities.Note & MisskeyEntity) {
	if (!paginator.enqueue(note) || !inScope(note)) return;
	adInsertionCounter++;

	if (instance.notesPerOneAd > 0 && adInsertionCounter % instance.notesPerOneAd === 0) {
		note._shouldInsertAd_ = true;
	}

	if (props.sound) {
		if (props.customSound) {
			sound.playMisskeySfxFile(props.customSound);
		} else {
			sound.playMisskeySfx($i && (note.userId === $i.id) ? 'noteMy' : 'note');
		}
	}
}

const stream = !props.visitorPreview && store.s.realtimeMode ? useStream() : null;
if (!props.visitorPreview && props.smartUpdates) useLiveFeed(rootEl, paginator, stream, POLLING_INTERVAL);

const connections = {
	antenna: null as Misskey.IChannelConnection<Misskey.Channels['antenna']> | null,
	homeTimeline: null as Misskey.IChannelConnection<Misskey.Channels['homeTimeline']> | null,
	localTimeline: null as Misskey.IChannelConnection<Misskey.Channels['localTimeline']> | null,
	hybridTimeline: null as Misskey.IChannelConnection<Misskey.Channels['hybridTimeline']> | null,
	globalTimeline: null as Misskey.IChannelConnection<Misskey.Channels['globalTimeline']> | null,
	main: null as Misskey.IChannelConnection<Misskey.Channels['main']> | null,
	userList: null as Misskey.IChannelConnection<Misskey.Channels['userList']> | null,
	channel: null as Misskey.IChannelConnection<Misskey.Channels['channel']> | null,
	roleTimeline: null as Misskey.IChannelConnection<Misskey.Channels['roleTimeline']> | null,
};

function connectChannel() {
	if (stream == null) return;
	if (props.src === 'antenna') {
		if (props.antenna == null) return;
		connections.antenna = stream.useChannel('antenna', {
			antennaId: props.antenna,
		});
		connections.antenna.on('note', prepend);
	} else if (props.src === 'home') {
		connections.homeTimeline = stream.useChannel('homeTimeline', {
			withRenotes: props.withRenotes,
			withFiles: props.onlyFiles ? true : undefined,
		});
		connections.main = stream.useChannel('main');
		connections.homeTimeline.on('note', prepend);
	} else if (props.src === 'local') {
		connections.localTimeline = stream.useChannel('localTimeline', {
			groupReplies: props.groupReplies,
			withRenotes: props.withRenotes,
			withReplies: props.withReplies,
			withFiles: props.onlyFiles ? true : undefined,
		});
		connections.localTimeline.on('note', prepend);
		if (props.groupReplies) connections.localTimeline.on('discussion', onDiscussion);
	} else if (props.src === 'social') {
		connections.hybridTimeline = stream.useChannel('hybridTimeline', {
			withRenotes: props.withRenotes,
			withReplies: props.withReplies,
			withFiles: props.onlyFiles ? true : undefined,
		});
		connections.hybridTimeline.on('note', prepend);
	} else if (props.src === 'global') {
		connections.globalTimeline = stream.useChannel('globalTimeline', {
			withRenotes: props.withRenotes,
			withFiles: props.onlyFiles ? true : undefined,
		});
		connections.globalTimeline.on('note', prepend);
	} else if (props.src === 'mentions') {
		connections.main = stream.useChannel('main');
		connections.main.on('mention', prepend);
	} else if (props.src === 'directs') {
		connections.main = stream.useChannel('main');
		connections.main.on('mention', note => {
			if (note.visibility === 'specified') {
				prepend(note);
			}
		});
	} else if (props.src === 'list') {
		if (props.list == null) return;
		connections.userList = stream.useChannel('userList', {
			withRenotes: props.withRenotes,
			withFiles: props.onlyFiles ? true : undefined,
			listId: props.list,
		});
		connections.userList.on('note', prepend);
	} else if (props.src === 'channel') {
		if (props.channel == null) return;
		connections.channel = stream.useChannel('channel', {
			channelId: props.channel,
		});
		connections.channel.on('note', prepend);
	} else if (props.src === 'role') {
		if (props.role == null) return;
		connections.roleTimeline = stream.useChannel('roleTimeline', {
			roleId: props.role,
		});
		connections.roleTimeline.on('note', prepend);
	}
}

function disconnectChannel() {
	for (const key in connections) {
		const conn = connections[key as keyof typeof connections];
		if (conn != null) {
			conn.dispose();
			connections[key as keyof typeof connections] = null;
		}
	}
}

if (store.s.realtimeMode) {
	connectChannel();
}

watch(() => [props.list, props.antenna, props.channel, props.role, props.withRenotes, props.withReplies, props.groupReplies, props.onlyFiles], () => {
	if (store.s.realtimeMode) {
		disconnectChannel();
		connectChannel();
	}
});
watch(() => props.withSensitive, reloadTimeline);

onUnmounted(() => {
	disconnectChannel();
});

async function refreshByPull() {
	if (paginator.fetching.value || paginator.fetchingNewer.value) return;
	if (!paginator.items.value.length) return reloadTimeline();

	// Keep the current window readable while the live timeline catches up.
	await paginator.init({ allowPartial: false, keepUntilSuccess: true });
	if (!rootEl.value?.isConnected) return;
	if (paginator.fetchNewerFailed.value) {
		toast(window.navigator.onLine ? i18n.ts._viewFeedback.failed : i18n.ts._communityRecovery.offline);
	} else {
		recentReplies.value.clear();
		adInsertionCounter = 0;
	}
}

function reloadTimeline() {
	recentReplies.value.clear();
	adInsertionCounter = 0;
	return paginator.reload();
}

defineExpose({
	reloadTimeline,
	loadOlder(distance = 0) {
		if (paginator.canFetchOlder.value && !paginator.fetchingOlder.value && !paginator.fetchOlderFailed.value) {
			if (distance > 30 && (props.src === 'local' || props.src === 'home')) {
				return paginator.fetchOlderBatch(Math.min(100, distance + 15));
			}
			return paginator.fetchOlder();
		}
		return undefined;
	},
});

function loadOnAppear() {
	if (visibleNotes.value.length && !paginator.fetchOlderFailed.value) void paginator.fetchOlder();
}
</script>

<style lang="scss" module>
.transition_x_move {
	transition: transform 0.7s cubic-bezier(0.23, 1, 0.32, 1);
}

.transition_x_enterActive {
	transition: transform 0.7s cubic-bezier(0.23, 1, 0.32, 1), opacity 0.7s cubic-bezier(0.23, 1, 0.32, 1);

	&.note,
	.note {
		/* Skip Note Rendering有効時、TransitionGroupでnoteを追加するときに一瞬がくっとなる問題を抑制する */
		content-visibility: visible !important;
	}
}

.transition_x_leaveActive {
	transition: height 0.2s cubic-bezier(0,.5,.5,1), opacity 0.2s cubic-bezier(0,.5,.5,1);
}

.transition_x_enterFrom {
	opacity: 0;
	transform: translateY(max(-64px, -100%));
}

@supports (interpolate-size: allow-keywords) {
	.transition_x_leaveTo {
		interpolate-size: allow-keywords; // heightのtransitionを動作させるために必要
		height: 0;
	}
}

.transition_x_leaveTo {
	opacity: 0;
}

.notes {
	container-type: inline-size;
	background: var(--MI_THEME-panel);
}

.note:not(:empty) {
	border-bottom: solid 0.5px var(--MI_THEME-divider);
}

.status {
	background: var(--MI_THEME-panel);
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
	padding: 20px;
}

.digest {
	margin-bottom: var(--home-gap, 16px);
	padding: 4px clamp(14px, 3vw, 22px) 8px;
	box-shadow: var(--home-shadow);
	header, button { display: flex; align-items: center; gap: 8px; }
	button { min-height: 40px; font-size: .95em; }
	header > button:first-child { margin-inline-end: auto; }
	header > button:last-child { width: 36px; justify-content: center; }
	header > button:first-child > i:first-child { color: var(--MI_THEME-accent); font-size: 18px; }
	small { display: block; color: var(--MI_THEME-fgTransparentWeak); padding-bottom: 4px; }
}

.highlight {
	display: grid;
	grid-template-columns: 28px minmax(0, 1fr) auto;
	align-items: center;
	gap: 10px;
	font-size: .95em;
	min-height: 46px;
	& + & { border-top: 1px solid var(--MI_THEME-divider); }
	&:hover { color: var(--MI_THEME-accent); }
}

.thumb { width: 28px; height: 28px; }
.replies { color: var(--MI_THEME-fgTransparentWeak); font-size: .92em; }

.home {
	background: transparent;

	> :not(:first-child) {
		margin-top: var(--home-gap, 16px);
	}

	.note:not(:empty), .ad, & + .more {
		background: var(--MI_THEME-panel);
		border: 0;
		border-radius: var(--MI-radius);
		box-shadow: var(--home-shadow, 0 5px 20px color-mix(in srgb, var(--MI_THEME-fgOnWhite) 12%, transparent));
	}

	.date {
		margin-block: 12px;
		padding: 0 12px;
		border: 0;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		font-variant-numeric: tabular-nums;

		&::before, &::after {
			content: "";
			flex: 1;
			height: 1px;
			background: var(--MI_THEME-divider);
		}
	}

	.ad, & + .more {
		margin-block: 12px;
	}
}

.new {
	--gapFill: 0.5px; // 上位ヘッダーの高さにフォントの関係などで少数が含まれると、レンダリングエンジンによっては隙間が表示されてしまうため、隙間を隠すために少しずらす

	position: sticky;
	top: calc(var(--MI-stickyTop, 0px) - var(--gapFill));
	z-index: 1000;
	width: 100%;
	box-sizing: border-box;
	padding: calc(10px + var(--gapFill)) 0 10px 0;
}

.new.floating {
	height: 0;
	padding: 0;
	pointer-events: none;
	overflow-anchor: none;

	.newButton {
		pointer-events: auto;
		transform: translateY(8px);
		min-height: 40px;
		padding: 0 16px;
		display: flex;
		align-items: center;
		gap: 6px;
		font-weight: 600;
		box-shadow: var(--home-shadow, 0 3px 12px rgb(0 0 0 / 14%));

		> span {
			min-width: 1.5em;
			line-height: 1.5;
			border-radius: 999px;
			background: rgb(255 255 255 / 20%);
			font-variant-numeric: tabular-nums;
		}
	}
}

/* 疑似progressive blur */
.newBg1, .newBg2 {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	bottom: 0;
}

.newBg1 {
	height: 100%;
	-webkit-backdrop-filter: var(--MI-blur, blur(2px));
	backdrop-filter: var(--MI-blur, blur(2px));
	mask-image: linear-gradient( /* 疑似Easing Linear Gradients */
		to top,
		rgb(0 0 0 / 0%) 0%,
		rgb(0 0 0 / 4.9%) 7.75%,
		rgb(0 0 0 / 10.4%) 11.25%,
		rgb(0 0 0 / 45%) 23.55%,
		rgb(0 0 0 / 55%) 26.45%,
		rgb(0 0 0 / 89.6%) 38.75%,
		rgb(0 0 0 / 95.1%) 42.25%,
		rgb(0 0 0 / 100%) 50%
	);
}

.newBg2 {
	height: 75%;
	-webkit-backdrop-filter: var(--MI-blur, blur(4px));
	backdrop-filter: var(--MI-blur, blur(4px));
	mask-image: linear-gradient( /* 疑似Easing Linear Gradients */
		to top,
		rgb(0 0 0 / 0%) 0%,
		rgb(0 0 0 / 4.9%) 15.5%,
		rgb(0 0 0 / 10.4%) 22.5%,
		rgb(0 0 0 / 45%) 47.1%,
		rgb(0 0 0 / 55%) 52.9%,
		rgb(0 0 0 / 89.6%) 77.5%,
		rgb(0 0 0 / 95.1%) 91.9%,
		rgb(0 0 0 / 100%) 100%
	);
}

.newButton {
	position: relative;
	display: block;
	padding: 6px 12px;
	border-radius: 999px;
	width: max-content;
	margin: auto;
	background: var(--MI_THEME-primaryButton, var(--MI_THEME-accent));
	color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
	font-size: 90%;

	&:is(:hover, :active) {
		background: var(--MI_THEME-primaryButtonHover, var(--MI_THEME-accent));
	}
}

.date {
	display: flex;
	font-size: 85%;
	align-items: center;
	justify-content: center;
	gap: 1em;
	padding: 8px 8px;
	margin: 0 auto;
	border-bottom: solid 0.5px var(--MI_THEME-divider);
}

.ad {
	padding: 8px;
	background-size: auto auto;
	background-image: repeating-linear-gradient(45deg, transparent, transparent 8px, var(--MI_THEME-bg) 8px, var(--MI_THEME-bg) 14px);
	border-bottom: solid 0.5px var(--MI_THEME-divider);

	&:empty {
		display: none;
	}
}

.more {
	display: block;
	width: 100%;
	box-sizing: border-box;
	padding: 16px;
	background: var(--MI_THEME-panel);
}
</style>
