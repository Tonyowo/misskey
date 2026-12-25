<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.shell, { [$style.split]: tab === 'conversation' && !side, [$style.side]: side }]">
	<PageWithHeader v-model:tab="primaryTab" :class="$style.page" :actions="headerActions" :tabs="prefer.s.showPageTabBarBottom ? [] : headerTabs" :swipable="true">
		<template #header>
			<div :class="$style.bar">
				<button v-for="item in headerTabs" :key="item.key" class="_button" :class="$style.tab" :aria-pressed="primaryTab === item.key" @click="primaryTab = item.key">{{ item.title }}</button>
				<button v-for="action in headerActions" :key="action.icon" class="_button" :class="$style.action" :aria-label="action.text" :title="action.text" @click="action.handler"><i :class="action.icon" aria-hidden="true"></i></button>
			</div>
		</template>
		<div :class="[$style.body, { [$style.conversations]: tab === 'conversation' }]">
			<div v-if="tab === 'groups' && groupsFocusTarget && groupsFocusTarget !== 'discover'" :class="$style.shortcuts">
				<button type="button" class="_button" @click="tab = 'conversation'"><i class="ti ti-arrow-left" aria-hidden="true"></i> {{ i18n.ts._messageCenter.backToChats }}</button>
				<button type="button" class="_button" @click="openGroups(null)">{{ i18n.ts._community.groups }}</button>
			</div>
			<div v-else-if="tab === 'notifications'" :class="$style.links">
				<MkA to="/announcements"><i class="ti ti-speakerphone" aria-hidden="true"></i> {{ i18n.ts._communityGuide.news }} <span v-if="$i?.hasUnreadAnnouncement" :class="$style.unseen" :aria-label="i18n.ts.youHaveUnreadAnnouncements">{{ i18n.ts.unread }}</span></MkA>
				<MkA to="/my/reports"><i class="ti ti-shield-check" aria-hidden="true"></i> {{ i18n.ts._communityGrowth.reports }}</MkA>
			</div>
			<template v-else-if="primaryTab === 'interactions'">
				<div :class="$style.filters" role="group" :aria-label="i18n.ts.filter">
					<button v-for="item in categories" :key="item.key" type="button" class="_button" :aria-pressed="tab === 'interactions' && category === item.key" @click="selectCategory(item.key)">{{ item.label }}</button>
				</div>
				<div v-if="category === 'mentions' || tab === 'directNotes'" :class="$style.direct">
					<button type="button" class="_textButton" :aria-label="tab === 'directNotes' ? i18n.ts._community.mentions : labels.direct" @click="tab === 'directNotes' ? selectCategory('mentions') : tab = 'directNotes'"><i class="ti" :class="tab === 'directNotes' ? 'ti-arrow-left' : 'ti-mail'" aria-hidden="true"></i> {{ tab === 'directNotes' ? i18n.ts._community.mentions : labels.direct }}</button>
				</div>
			</template>
			<div v-if="tab === 'notifications'" :class="$style.filters" role="group" :aria-label="i18n.ts.notificationType">
				<button v-for="item in systemCategories" :key="item.key" type="button" class="_button" :aria-pressed="systemCategory === item.key" @click="systemCategory = item.key">{{ item.label }}</button>
			</div>
			<XWorkAlerts v-if="$i" v-show="tab === 'notifications' && systemCategory === 'system'" ref="workAlerts" @count="workCount = $event"/>
			<XSeriesUpdates v-if="$i" v-show="tab === 'notifications' && systemCategory === 'system'" ref="seriesUpdates" @count="seriesCount = $event"/>
			<MkInfo v-if="summaryFailed && primaryTab === 'conversation'" warn>
				{{ i18n.ts._communityContent.syncFailed }} <button class="_textButton" @click="fetchCounts">{{ i18n.ts.retry }}</button>
			</MkInfo>
			<XHome
				v-if="chatAvailable && tab === 'conversation'"
				:filter="filter"
				:query="q"
				@unread="historyUnread = $event"
				@start="startChat"
				@empty="emptyInbox = $event"
				@update:filter="filter = $event"
				@update:query="q = $event"
			>
				<template #tools="{ empty }">
					<button v-if="!empty && $i?.policies.chatAvailability === 'available'" type="button" class="_button" :class="$style.tool" :title="i18n.ts._community.startChat" :aria-label="i18n.ts._community.startChat" @click="startChat"><i class="ti ti-message-plus" aria-hidden="true"></i></button>
					<button type="button" class="_button" :class="$style.tool" :title="i18n.ts._messageCenter.groupHub" :aria-label="i18n.ts._messageCenter.groupHub" @click="openGroups(null)"><i class="ti ti-users-group" aria-hidden="true"></i></button>
				</template>
				<div v-if="tasks.length" :class="$style.tasks">
					<button v-for="item in tasks" :key="item.target" type="button" class="_button" @click="openGroups(item.target)">
						{{ item.label }} <b v-if="!summaryFailed">{{ item.count }}</b>
					</button>
				</div>
			</XHome>
			<XGroups v-else-if="chatAvailable && tab === 'groups'" :key="taskTarget ?? 'all'" :focusTarget="taskTarget" :discover="groupsFocusTarget === 'discover'" :tasks="tasks" :summaryFailed="summaryFailed" @back="tab = 'conversation'" @focus="openGroups"/>
			<div v-else-if="tab === 'interactions' || tab === 'notifications'" class="_gaps">
				<MkA v-if="tab === 'interactions' && (category === 'followers' || category === 'interactions') && $i?.hasPendingReceivedFollowRequest" :class="$style.shortcuts" to="/my/follow-requests">{{ i18n.ts.followRequests }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				<MkStreamingNotificationsTimeline ref="activity" :key="tab + (tab === 'notifications' ? systemCategory : category)" inbox :class="$style.notifications" :excludeTypes="excludeTypes"/>
			</div>
			<div v-else-if="tab === 'directNotes'" class="_gaps">
				<MkInfo>{{ i18n.ts._community.directedInfo }}</MkInfo>
				<MkNotesTimeline :paginator="directNotesPaginator"/>
			</div>
		</div>
	</PageWithHeader>
	<div v-if="tab === 'conversation' && !side" :class="$style.empty">
		<template v-if="emptyInbox && !q && $i?.policies.chatAvailability === 'available'">
			<i class="ti ti-user-search" aria-hidden="true"></i>
			<MkA class="_link" to="/explore#users">{{ i18n.ts._community.explorePeople }}</MkA>
		</template>
		<template v-else>
			<i class="ti ti-messages" aria-hidden="true"></i>
			{{ i18n.ts._messageCenter.pickChat }}
		</template>
	</div>
</div>
</template>

<script lang="ts" setup>
import XWorkAlerts from '@/pages/kuping-alerts.vue';
import { computed, markRaw, onActivated, onDeactivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import { useInterval } from '@@/js/use-interval.js';
import XSeriesUpdates from '../gallery/series-updates.vue';
import XHome from './home.home.vue';
import XGroups from './home.groups.vue';
import {
	availableChatHomeTab,
	buildChatHomeQuery,
	parseChatHomeFilter,
	parseChatHomeFocus,
	parseChatHomeTab,
	parseCategory,
	primaryChatTab,
} from './home.route.js';
import type { ChatConversationFilter } from './history-items.js';
import type { ChatHomeFocusTarget, ChatHomeTab, InteractionCategory } from './home.route.js';
import type { PageHeaderItem } from '@/types/page-header.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { emitChatHomeInvalidated } from './state.js';
import { useGlobalEvent } from '@/events.js';
import { useRouter } from '@/router.js';
import { i18n } from '@/i18n.js';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import { Paginator } from '@/utility/paginator.js';
import type { entities } from 'misskey-js';
import MkStreamingNotificationsTimeline from '@/components/MkStreamingNotificationsTimeline.vue';
import MkInfo from '@/components/MkInfo.vue';
import { unreadGroups } from '@/utility/notification-groups.js';
import { excludedNotificationTypes } from '@/utility/notification-categories.js';
import { updateCurrentAccount } from '@/accounts.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { $i } from '@/i.js';

type GroupFocusTarget = ChatHomeFocusTarget | null;

const props = defineProps<{
	side?: boolean;
	tab?: ChatHomeTab;
	filter?: ChatConversationFilter;
	q?: string;
	focus?: ChatHomeFocusTarget;
	category?: string;
}>();

const router = useRouter();

const chatAvailable = computed(() => $i?.policies.chatAvailability !== 'unavailable');
const tab = ref<ChatHomeTab>(availableChatHomeTab(props.tab, chatAvailable.value));
const primaryTab = computed<ChatHomeTab>({
	get: () => primaryChatTab(tab.value),
	set: value => { tab.value = availableChatHomeTab(value, chatAvailable.value); },
});
const filter = ref<ChatConversationFilter>(parseChatHomeFilter(props.filter));
const q = ref(props.q ?? '');
const groupsFocusTarget = ref<GroupFocusTarget>(parseChatHomeFocus(props.focus));
const taskTarget = computed(() => groupsFocusTarget.value === 'discover' ? null : groupsFocusTarget.value);
const summaryFailed = ref(false);
const summary = ref<entities.ChatSummaryResponse>({
	invitations: 0,
	myRequests: 0,
	joiningRooms: 0,
	ownedRooms: 0,
	pendingRequests: 0,
	unreadConversations: 0,
	unreadDirectConversations: 0,
	unreadGroupConversations: 0,
	unreadMentionConversations: 0,
});

const seriesUpdates = useTemplateRef('seriesUpdates');
const workAlerts = useTemplateRef('workAlerts');
const workCount = ref(0);
const seriesCount = ref(0);
const labels = i18n.ts._communityContent;
const historyUnread = ref(0);
const emptyInbox = ref(false);
const tasks = computed(() => [
	{ target: 'approvals' as const, label: i18n.ts._community.approvals, count: summary.value.pendingRequests },
	{ target: 'invitations' as const, label: i18n.ts._community.invitations, count: summary.value.invitations },
	{ target: 'requests' as const, label: i18n.ts._community.requests, count: summary.value.myRequests },
].filter(item => item.count > 0 || (summaryFailed.value && item.target !== 'approvals')));
const category = ref(parseCategory(props.category));

function selectCategory(value: InteractionCategory) {
	category.value = value;
	tab.value = 'interactions';
}

const categories = [
	{ key: 'interactions', label: i18n.ts.all },
	{ key: 'comments', label: i18n.ts._community.comment },
	{ key: 'mentions', label: i18n.ts._community.mentions },
	{ key: 'likes', label: i18n.ts._community.likes },
	{ key: 'reposts', label: i18n.ts._community.reposts },
	{ key: 'followers', label: i18n.ts._messageCenter.followActivity },
] as const;
const systemCategories = [
	{ key: 'system', label: i18n.ts.all },
	{ key: 'security', label: i18n.ts.security },
	{ key: 'achievements', label: i18n.ts.achievements },
] as const;
const systemCategory = ref<typeof systemCategories[number]['key']>('system');
const excludeTypes = computed(() => excludedNotificationTypes(tab.value === 'notifications' ? systemCategory.value : category.value));
const directNotesPaginator = markRaw(new Paginator('notes/mentions', {
	limit: 10,
	params: { visibility: 'specified' },
}));

const activity = useTemplateRef('activity');
const reading = ref(false);
const headerActions = computed<PageHeaderItem[]>(() => {
	const actions: PageHeaderItem[] = [];
	const chat = tab.value === 'conversation';
	if (chat ? chatCount.value || $i?.hasUnreadChatMessages
		: (tab.value === 'interactions' || tab.value === 'notifications') && ($i?.hasUnreadNotification || workCount.value > 0 || seriesCount.value > 0)) {
		actions.push({
			icon: 'ti ti-checks',
			text: chat ? i18n.ts._community.readChats : labels.readAll,
			handler: () => readAll(chat),
		});
	}
	return actions;
});

async function readAll(chat: boolean) {
	if (reading.value) return;
	reading.value = true;
	try {
		const { canceled } = await os.confirm({
			type: 'question',
			okText: i18n.ts.markAllAsRead,
			title: chat ? i18n.ts._community.readChats : labels.readAll,
			text: chat ? i18n.ts._messageCenter.chatReadScope : i18n.ts._messageCenter.activityReadScope,
		});
		if (canceled) return;
		if (chat) {
			await os.apiWithDialog('chat/read-all', {});
			requestId++;
			historyUnread.value = 0;
			summary.value = { ...summary.value, unreadConversations: 0 };
			updateCurrentAccount({ hasUnreadChatMessages: false });
			emitChatHomeInvalidated({ reason: 'chat-read-all-from-home' });
		} else {
			await os.apiWithDialog('notifications/mark-all-as-read', {});
			activity.value?.markAllRead?.();
			updateCurrentAccount({ hasUnreadNotification: false, unreadNotificationsCount: 0 });
			if (await workAlerts.value?.markAllRead?.() === false) os.alert({ type: 'error', text: i18n.ts.tryAgain });
			if (seriesCount.value > 0) await seriesUpdates.value?.markAllRead?.();
		}
	} catch {
		// apiWithDialog reports failures. Leave the unread state intact.
	} finally {
		reading.value = false;
	}
}

async function startChat() {
	if ($i?.policies.chatAvailability !== 'available') return;
	const user = await os.selectUser({ includeSelf: false, localOnly: true, chat: true });
	router.push('/chat/user/:userId', { params: { userId: user.id } });
}

function withCount(label: string, count: number) {
	return count > 0 ? `${label} ${count > 99 ? '99+' : count}` : label;
}

// Only split the global unread total if the snapshot accounts for every receipt.
const countsByTab = ref<ReturnType<typeof unreadGroups>>(null);
watch(() => [$i?.hasUnreadNotification, $i?.unreadNotificationsCount] as const, ([hasUnread, total], _, onCleanup) => {
	countsByTab.value = null;
	if (!hasUnread || !total || total > 100) return;
	const controller = new AbortController();
	const timer = window.setTimeout(async () => {
		const items = await misskeyApi('i/notifications', { limit: 100, markAsRead: false }, undefined, controller.signal).catch(() => null);
		if (controller.signal.aborted || !items) return;
		countsByTab.value = unreadGroups(items, total, prefer.s.useGroupedNotifications);
	}, 450);
	onCleanup(() => {
		window.clearTimeout(timer);
		controller.abort();
	});
}, { immediate: true });

const chatCount = computed(() => summaryFailed.value ? historyUnread.value : summary.value.unreadConversations);
const headerTabs = computed<{ key: ChatHomeTab; title: string }[]>(() => [
	...(chatAvailable.value ? [{
		key: 'conversation' as const,
		title: withCount(labels.chat, chatCount.value),
	}] : []),
	{ key: 'interactions', title: withCount(i18n.ts._community.interactions, countsByTab.value?.activity ?? 0) },
	{ key: 'notifications', title: withCount(i18n.ts.notifications, seriesCount.value + workCount.value + (countsByTab.value?.system ?? 0)) },
]);

let syncingRoute = false;

function syncRoute() {
	if (syncingRoute || !active) return;

	const nextQuery = buildChatHomeQuery({
		tab: tab.value,
		category: category.value,
		filter: filter.value,
		q: q.value,
		focus: groupsFocusTarget.value,
	});

	if (props.side) {
		if (tab.value !== 'conversation') router.push('/my/messages', { query: nextQuery });
		return;
	}

	const currentQuery = buildChatHomeQuery({
		tab: parseChatHomeTab(props.tab),
		category: parseCategory(props.category),
		filter: parseChatHomeFilter(props.filter),
		q: props.q ?? '',
		focus: parseChatHomeFocus(props.focus),
	});

	if (JSON.stringify(nextQuery) === JSON.stringify(currentQuery)) {
		return;
	}

	syncingRoute = true;
	router.replace(router.currentRoute.value.path === '/chat' ? '/chat' : '/my/messages', {
		query: nextQuery,
	});
	queueMicrotask(() => {
		syncingRoute = false;
	});
}

let requestId = 0;

async function fetchCounts() {
	if (!chatAvailable.value) return;
	const id = ++requestId;
	const counts = await misskeyApi('chat/summary', {}, undefined, AbortSignal.timeout?.(15000)).catch(() => null);
	if (id !== requestId || !chatAvailable.value) return;
	summaryFailed.value = !counts;
	if (!counts) return;
	summary.value = counts;
	const unread = counts.unreadConversations > 0;
	if ($i?.hasUnreadChatMessages !== unread) updateCurrentAccount({ hasUnreadChatMessages: unread });
}

function openGroups(target: GroupFocusTarget) {
	groupsFocusTarget.value = target;
	tab.value = 'groups';
}

let active = false;

function activate() {
	if (!active) void fetchCounts();
	active = true;
}

// Match the history fallback when the stream is unavailable or disabled.
useInterval(() => {
	if (active && !window.document.hidden) void fetchCounts();
}, 30000, { immediate: false, afterMounted: true });

function onVisible() {
	if (active && !window.document.hidden) emitChatHomeInvalidated({ reason: 'visible' });
}

onMounted(() => {
	activate();
	window.document.addEventListener('visibilitychange', onVisible);
});
onUnmounted(() => window.document.removeEventListener('visibilitychange', onVisible));
onActivated(activate);

function deactivate() {
	active = false;
	requestId++;
}

onDeactivated(deactivate);
onUnmounted(deactivate);

useGlobalEvent('chatHomeInvalidated', () => {
	if (active) void fetchCounts();
});

watch([() => props.tab, chatAvailable], ([value, available]) => {
	tab.value = availableChatHomeTab(value, available);
});

watch(chatAvailable, available => {
	if (!available) requestId++;
	if (available && active) void fetchCounts();
});

watch(() => props.filter, (value) => {
	filter.value = parseChatHomeFilter(value);
});

watch(() => props.q, (value) => {
	if (q.value.trim() !== (value ?? '').trim()) q.value = value ?? '';
});

watch(() => props.focus, (value) => {
	groupsFocusTarget.value = parseChatHomeFocus(value);
});

watch(() => props.category, value => {
	category.value = parseCategory(value);
});

watch([tab, filter, q, groupsFocusTarget, category], () => {
	syncRoute();
});

if (!props.side) definePage(() => ({
	title: i18n.ts._community.messages,
	icon: 'ti ti-messages',
}));
</script>

<style lang="scss" module>
.shortcuts {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: flex-start;
	gap: 0 16px;
	padding: 4px 12px;
	margin-bottom: 12px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-panel);
	font-size: .92em;

	button, a {
		line-height: 44px;
	}

	i {
		color: var(--MI_THEME-accent);
	}

	b {
		border-radius: 12px;
		background: var(--MI_THEME-indicator);
		color: var(--MI_THEME-fgOnAccent);
		padding: 2px 6px;
	}
}

.shell {
	height: 100%;
	display: flex;
	width: 100%;
	max-width: 772px;
	margin-inline: auto;
	min-width: 0;
	box-sizing: border-box;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	container-type: inline-size;
}

.page {
	min-width: 0;
	flex: 1;
	background: var(--MI_THEME-panel);
	overflow-y: auto;
}

.empty { display: none; }

@media (min-width: 961px) {
	.shell:not(.side) {
		margin-block-end: 16px;
		height: calc(100% - 16px);
		border: 1px solid var(--MI_THEME-divider);
		border-top: 0;
		border-radius: 0 0 var(--MI-radius) var(--MI-radius);
		box-shadow: var(--home-shadow);
		overflow: clip;
	}

	.shell.split { max-width: var(--home-chat-width, 1020px); }

	.split .page {
		flex: 0 0 clamp(284px, 32%, 360px);
		border-inline-end: 1px solid var(--MI_THEME-divider);
	}

	.empty {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		flex-direction: column;
		gap: 16px;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		background: var(--MI_THEME-bg);
		i {
			display: grid;
			place-items: center;
			width: 64px;
			height: 64px;
			border-radius: 50%;
			font-size: 30px;
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
		}
		button { color: var(--MI_THEME-accent); min-height: 44px; }
	}
}

@container (max-width: 719px) {
	.shell.split .page { flex: 1; border: 0; }
	.shell .empty { display: none; }
}

.bar {
	position: relative;
	background: var(--MI_THEME-panel);
	display: flex;
	align-items: center;
	justify-content: center;
	min-height: var(--community-header-height, 54px);
	padding-inline: 48px;
}

.tab {
	position: relative;
	font-size: 1rem;
	padding-inline: clamp(5px, 2cqi, 14px);
	white-space: nowrap;
	min-height: var(--community-header-height, 54px);
	min-width: 48px;
	align-self: stretch;
	&[aria-pressed=true] {
		color: var(--MI_THEME-accent);
		font-weight: 600;
		&::after {
			content: '';
			position: absolute;
			inset: auto 10px 1px;
			height: 3px;
			background: var(--MI_THEME-brand, var(--MI_THEME-accent));
			border-radius: 4px;
		}
	}
}

.action {
	position: absolute;
	right: 10px;
	width: 44px;
	height: 44px;
	font-size: 18px;
	color: var(--MI_THEME-accent);
	border-radius: 50%;
	background: var(--MI_THEME-accentedBg);
	background-clip: padding-box;
	border: 5px solid transparent;

}

.body { padding: 0 18px 18px; }
.conversations { padding-inline: 14px; }

.tool {
	width: 44px;
	height: 44px;
	border-radius: 50%;
	color: var(--MI_THEME-accent);
	font-size: 20px;
	&:hover, &:focus-visible { background: var(--MI_THEME-accentedBg); }
}

.links, .tasks {
	display: flex;
	gap: 8px;
	margin: 8px 0 12px;
	flex-wrap: wrap;
	> a, > button {
		flex: 1 1 0;
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 7px;
		min-height: 46px;
		padding: 0 6px;
		background: var(--MI_THEME-bg);
		border-radius: 12px;
		font-size: .93rem;
		overflow-wrap: anywhere;
		&:hover { background: var(--MI_THEME-accentedBg); text-decoration: none; }
		i { color: var(--MI_THEME-accent); font-size: 18px; }
	}
}
.tasks > button { flex-basis: auto; color: var(--MI_THEME-accent); }
.unseen { font-size: .85em; color: var(--MI_THEME-accent); }
.direct {
	display: flex;
	justify-content: flex-end;
	button { min-height: 40px; }
}

.filters {
	display: flex;
	gap: 8px;
	padding: 6px 0;
	flex-wrap: wrap;
	button {
		white-space: nowrap;
		min-height: 44px;
		padding-inline: 12px;
		border-radius: 999px;
		background: var(--MI_THEME-bg);
		background-clip: padding-box;
		border-block: 6px solid transparent;
		font-size: .9em;
		&[aria-pressed=true] { background-color: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); font-weight: 600; }
	}
	@container (max-width: 450px) {
		gap: 4px;
		margin-inline: -8px;
		> button { flex: 1 0 auto; padding-inline: 5px; }
	}
	@container (max-width: 350px) {
		gap: 2px;
		> button { padding-inline: 3px; font-size: .85em; }
	}
}

.notifications {
	--inset: 0px;
	overflow: clip;
}
</style>
