<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<component :is="prefer.s.enablePullToRefresh ? MkPullToRefresh : 'div'" :refresher="() => reload()">
	<MkLoading v-if="paginator.fetching.value"/>

	<MkError v-else-if="paginator.error.value" @retry="paginator.init()"/>

	<div v-else-if="paginator.items.value.length === 0" key="_empty_">
		<slot name="empty"><MkResult type="empty" emptyIcon="ti-bell" :text="i18n.ts.noNotifications"/></slot>
	</div>

	<div v-else ref="rootEl">
		<slot name="beforeItems"/>
		<component
			:is="prefer.s.animation ? TransitionGroup : 'div'" :class="[$style.notifications]"
			:enterActiveClass="$style.transition_x_enterActive"
			:leaveActiveClass="$style.transition_x_leaveActive"
			:enterFromClass="$style.transition_x_enterFrom"
			:leaveToClass="$style.transition_x_leaveTo"
			:moveClass="$style.transition_x_move"
			tag="div"
		>
			<div v-for="(group, i) in displayedNotifications" :key="group.notification.id" v-observe-notification="group.sourceIds" :data-scroll-anchor="group.notification.id" :class="[$style.item, { [$style.unread]: !group.notification.isRead }]">
				<div v-if="!inbox && i > 0 && isSeparatorNeeded(displayedNotifications[i -1].notification.createdAt, group.notification.createdAt)" :class="$style.date">
					<span><i class="ti ti-chevron-up"></i> {{ getSeparatorInfo(displayedNotifications[i -1].notification.createdAt, group.notification.createdAt)?.prevText }}</span>
					<span style="height: 1em; width: 1px; background: var(--MI_THEME-divider);"></span>
					<span>{{ getSeparatorInfo(displayedNotifications[i -1].notification.createdAt, group.notification.createdAt)?.nextText }} <i class="ti ti-chevron-down"></i></span>
				</div>
				<MkA v-for="hint in guideLinks(group.sourceIds)" :key="hint.to" :to="hint.to" :class="$style.hint">
					<i class="ti" :class="hint.icon" aria-hidden="true"></i>
					{{ hint.text }}
					<i class="ti ti-chevron-right" aria-hidden="true"></i>
				</MkA>
				<MkNote v-if="['reply', 'quote', 'mention'].includes(group.notification.type) && 'note' in group.notification" :class="$style.content" :note="group.notification.note" :withHardMute="true" :compact="inbox" locateReply :interactionLabel="inbox ? interactionLabel(group.notification) : undefined"/>
				<XNotification v-else :class="$style.content" :notification="group.notification" :withTime="true" :full="true" :inbox="inbox"/>
			</div>
		</component>
		<button v-show="paginator.canFetchOlder.value" key="_more_" v-appear="prefer.s.enableInfiniteScroll && !paginator.fetchOlderFailed.value ? loadOnAppear : null" type="button" :disabled="paginator.fetchingOlder.value" class="_button" :class="$style.more" @click="paginator.fetchOlder">
			<div v-if="!paginator.fetchingOlder.value">{{ paginator.fetchOlderFailed.value ? i18n.ts._viewFeedback.retryPage : i18n.ts.loadMore }}</div>
			<MkLoading v-else/>
		</button>
	</div>
</component>
</template>

<script lang="ts" setup>
import { shallowRef, onUnmounted, onMounted, onActivated, onDeactivated, computed, useTemplateRef, TransitionGroup, markRaw, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { notificationTypes } from 'misskey-js';
import { useInterval } from '@@/js/use-interval.js';
import { useDocumentVisibility } from '@@/js/use-document-visibility.js';
import { getScrollContainer, scrollToTop } from '@@/js/scroll.js';
import type { ObjectDirective } from 'vue';
import XNotification from '@/components/MkNotification.vue';
import MkNote from '@/components/MkNote.vue';
import { useStream } from '@/stream.js';
import { i18n } from '@/i18n.js';
import MkPullToRefresh from '@/components/MkPullToRefresh.vue';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { isSeparatorNeeded, getSeparatorInfo } from '@/utility/timeline-date-separate.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { groupNotifications } from '@/utility/notification-groups.js';
import { updateCurrentAccount } from '@/accounts.js';
import { $i } from '@/i.js';
import { replyLocation } from '@/utility/community-content.js';
import { canGuide, finishGuide, interactionKind } from '@/utility/first-week.js';
import { Paginator } from '@/utility/paginator.js';

const props = defineProps<{
	inbox?: boolean;
	previewOnly?: boolean;
	excludeTypes?: typeof notificationTypes[number][] | null;
}>();

function interactionLabel(item: Misskey.entities.Notification) {
	const labels = i18n.ts._messageCenter;
	if (item.type === 'reply') return item.note.reply?.replyId ? labels.replied : labels.commented;
	if (item.type === 'mention') return labels.mentioned;
	if (item.type === 'quote') return labels.quoted;
	return undefined;
}

const rootEl = useTemplateRef('rootEl');

const paginator = markRaw(new Paginator('i/notifications', {
	limit: 20,
	computedParams: computed(() => ({
		excludeTypes: props.excludeTypes ?? undefined,
		markAsRead: false,
	})),
}));
const displayedNotifications = computed(() => groupNotifications(paginator.items.value, prefer.s.useGroupedNotifications));
type GuideLink = { id: string; to: string; text: string; icon: string };
const guided = shallowRef<Partial<Record<'like' | 'reply', GuideLink>>>({});

function guideVisible(items: Misskey.entities.Notification[]) {
	if (!$i || !props.inbox || props.previewOnly) return;
	for (const item of items) {
		const kind = interactionKind(item, $i.id);
		if (!kind || guided.value[kind] || !canGuide($i, kind)) continue;
		if (item.type !== 'reply' && item.type !== 'reaction') continue;
		const labels = i18n.ts._communityLayout;
		const link = item.type === 'reply' && item.note.replyId
			? { to: replyLocation(item.note.replyId, item.note.id), text: labels.replyTip, icon: 'ti-message-circle' }
			: { to: '/notes/' + item.note.id + '/reactions', text: labels.likeTip, icon: 'ti-heart' };
		guided.value = { ...guided.value, [kind]: { id: item.id, ...link } };
		finishGuide($i, kind);
	}
}

function guideLinks(ids: string[]) {
	return Object.values(guided.value).filter(link => ids.includes(link.id));
}

const visibleIds = new Map<Element, string[]>();
const intersecting = new Set<Element>();
let readTimer: number | null = null;
let marking = false;
let active = true;
let failures = 0;
let readGeneration = 0;
let receiptVersion = 0;

function markAllRead() {
	readGeneration++;
	for (const item of paginator.items.value) item.isRead = true;
}

const observer = new IntersectionObserver(entries => {
	for (const entry of entries) {
		if (entry.isIntersecting && (entry.intersectionRatio ?? 1) >= 0.1 && visibleIds.has(entry.target)) {
			intersecting.add(entry.target);
		} else {
			intersecting.delete(entry.target);
		}
	}
	scheduleRead();
}, { threshold: 0.1 });

// Rows are assembled before their parent is connected. Observe each row for its own lifetime.
const vObserveNotification: ObjectDirective<Element, string[]> = {
	mounted(el, { value }) {
		visibleIds.set(el, value);
		observer.observe(el);
	},
	updated(el, { value }) {
		visibleIds.set(el, value);
		if (intersecting.has(el)) scheduleRead();
	},
	beforeUnmount(el) {
		observer.unobserve(el);
		visibleIds.delete(el);
		intersecting.delete(el);
	},
};

function scheduleRead(delay = 350) {
	if (!active || props.previewOnly || readTimer != null || marking || window.document.hidden) return;
	readTimer = window.setTimeout(() => { readTimer = null; void markVisibleRead(); }, delay);
}

async function markVisibleRead() {
	if (!active || props.previewOnly || window.document.hidden || marking) return;
	const visible = new Set([...intersecting].flatMap(el => visibleIds.get(el) ?? []));
	const unread = paginator.items.value.filter(item => visible.has(item.id) && !item.isRead);
	const ids = [...new Set(unread.map(item => item.id))].slice(0, 100);
	if (!ids.length) return;
	marking = true;
	const generation = readGeneration;
	const version = receiptVersion;
	try {
		const { unreadCount } = await misskeyApi('notifications/read', { notificationIds: ids });
		if (generation !== readGeneration) return;
		failures = 0;
		if (version === receiptVersion) updateCurrentAccount({ hasUnreadNotification: unreadCount > 0, unreadNotificationsCount: unreadCount });
		for (const item of paginator.items.value) if (ids.includes(item.id)) item.isRead = true;
		guideVisible(unread.slice(0, 100));
	} catch {
		failures++;
	} finally {
		marking = false;
	}
	if (intersecting.size > 0 && failures <= 3) scheduleRead(failures ? 1500 * 2 ** (failures - 1) : 350);
}

const MIN_POLLING_INTERVAL = 1000 * 10;
const POLLING_INTERVAL =
	prefer.s.pollingInterval === 1 ? MIN_POLLING_INTERVAL * 1.5 * 1.5 :
	prefer.s.pollingInterval === 2 ? MIN_POLLING_INTERVAL * 1.5 :
	prefer.s.pollingInterval === 3 ? MIN_POLLING_INTERVAL :
	MIN_POLLING_INTERVAL;

if (!store.s.realtimeMode) {
	useInterval(async () => {
		paginator.fetchNewer({
			toQueue: false,
		});
	}, POLLING_INTERVAL, {
		immediate: false,
		afterMounted: true,
	});
}

function isTop() {
	if (scrollContainer == null) return true;
	if (rootEl.value == null) return true;
	const scrollTop = scrollContainer.scrollTop;
	const tlTop = rootEl.value.offsetTop - scrollContainer.offsetTop;
	return scrollTop <= tlTop;
}

function releaseQueue() {
	paginator.releaseQueue();
	if (rootEl.value) scrollToTop(rootEl.value);
}

let scrollContainer: HTMLElement | null = null;

function onScrollContainerScroll() {
	if (isTop()) {
		paginator.releaseQueue();
	}
}

watch(rootEl, (el) => {
	if (el && scrollContainer == null) {
		scrollContainer = getScrollContainer(el);
		if (scrollContainer == null) return;
		scrollContainer.addEventListener('scroll', onScrollContainerScroll, { passive: true }); // ほんとはscrollendにしたいけどiosが非対応
	}
}, { immediate: true });

const visibility = useDocumentVisibility();
let isPausingUpdate = false;

watch(visibility, () => {
	if (visibility.value === 'visible') scheduleRead();
	if (visibility.value === 'hidden') {
		isPausingUpdate = true;
	} else { // 'visible'
		isPausingUpdate = false;
		if (isTop()) {
			releaseQueue();
		}
	}
});

function onNotification(notification: Misskey.entities.Notification) {
	const isMuted = props.excludeTypes ? props.excludeTypes.includes(notification.type as typeof notificationTypes[number]) : false;

	if (!isMuted && !paginator.items.value.some(item => item.id === notification.id)) {
		if (isTop() && !isPausingUpdate) {
			paginator.prepend(notification);
		} else {
			paginator.enqueue(notification);
		}
	}
}

function reload() {
	return paginator.reload();
}

let connection: Misskey.IChannelConnection<Misskey.Channels['main']> | null = null;

function resumeRead() {
	failures = 0;
	scheduleRead();
}

onDeactivated(() => { active = false; });
onActivated(() => {
	active = true;
	resumeRead();
});

onMounted(() => {
	window.addEventListener('online', resumeRead);
	paginator.init();

	if (paginator.computedParams) {
		watch(paginator.computedParams, () => {
			paginator.reload();
		}, { immediate: false, deep: true });
	}

	connection = useStream().useChannel('main');
	if (store.s.realtimeMode) {
		connection.on('notification', onNotification);
	}
	connection.on('notificationFlushed', reload);
	connection.on('notificationsRead', ({ notificationIds, unreadCount }) => {
		receiptVersion++;
		updateCurrentAccount({ hasUnreadNotification: unreadCount > 0, unreadNotificationsCount: unreadCount });
		for (const item of paginator.items.value) if (notificationIds.includes(item.id)) item.isRead = true;
	});
	connection.on('readAllNotifications', () => {
		markAllRead();
		updateCurrentAccount({ hasUnreadNotification: false, unreadNotificationsCount: 0 });
	});
});

onUnmounted(() => {
	active = false;
	readGeneration++;
	window.removeEventListener('online', resumeRead);
	observer.disconnect();
	visibleIds.clear();
	intersecting.clear();
	if (readTimer != null) window.clearTimeout(readTimer);
	if (connection) connection.dispose();
	if (scrollContainer != null) {
		scrollContainer.removeEventListener('scroll', onScrollContainerScroll);
	}
});

defineExpose({
	markAllRead,
	reload,
});

function loadOnAppear() {
	if (!paginator.fetchOlderFailed.value) void paginator.fetchOlder();
}
</script>

<style lang="scss" module>
.hint {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 12px 16px 4px;
	font-size: 0.9em;
	line-height: 1.5;

	i { color: var(--MI_THEME-accent); font-size: 1.2em; }
	i:last-child { margin-left: auto; font-size: 1em; }
}

.unread {
	box-shadow: inset 3px 0 var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 5%, var(--MI_THEME-panel));
}
.transition_x_move {
	transition: transform 0.7s cubic-bezier(0.23, 1, 0.32, 1);
}

.transition_x_enterActive {
	transition: transform 0.7s cubic-bezier(0.23, 1, 0.32, 1), opacity 0.7s cubic-bezier(0.23, 1, 0.32, 1);

	&.content,
	.content {
		/* Skip Note Rendering有効時、TransitionGroupで通知を追加するときに一瞬がくっとなる問題を抑制する */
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
	.transition_x_enterFrom {
		interpolate-size: allow-keywords; // heightのtransitionを動作させるために必要
		height: 0;
	}
}

.transition_x_leaveTo {
	opacity: 0;
}

.notifications {
	container-type: inline-size;
	background: var(--MI_THEME-panel);
}

.item {
	border-bottom: solid 0.5px var(--MI_THEME-divider);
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

.more {
	display: block;
	width: 100%;
	box-sizing: border-box;
	padding: 16px;
	background: var(--MI_THEME-panel);
	border-top: solid 0.5px var(--MI_THEME-divider);
}
</style>
