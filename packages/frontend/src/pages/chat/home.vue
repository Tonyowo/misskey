<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :actions="headerActions" :tabs="headerTabs" :swipable="true">
	<div class="_spacer" style="--MI_SPACER-w: 700px;">
		<div v-if="tab === 'conversation' || tab === 'notifications'" :class="$style.shortcuts">
			<button v-if="tab === 'conversation'" class="_button" @click="tab = 'groups'"><i class="ti ti-users-group" aria-hidden="true"></i> {{ i18n.ts._community.groups }} <b v-if="requests">{{ requests }}</b></button>
			<MkA v-else to="/announcements"><i class="ti ti-speakerphone" aria-hidden="true"></i> {{ i18n.ts.announcements }}</MkA>
			<MkA v-if="tab === 'notifications'" to="/my/reports"><i class="ti ti-shield-check" aria-hidden="true"></i> {{ i18n.ts._communityGrowth.reports }}</MkA>
			<button class="_button" @click="tab = 'directNotes'"><i class="ti ti-mail" aria-hidden="true"></i> {{ labels.direct }}</button>
		</div>
		<XHome
			v-if="chatAvailable && tab === 'conversation'"
			:summary="summary"
			:filter="filter"
			:query="q"
			@openGroups="openGroups"
			@update:filter="filter = $event"
			@update:query="q = $event"
		/>
		<XGroups v-else-if="chatAvailable && tab === 'groups'" :focusTarget="groupsFocusTarget"/>
		<div v-else-if="tab === 'interactions' || tab === 'notifications'" class="_gaps">
			<div v-if="$i?.hasUnreadNotification" :class="$style.shortcuts">
				<span>{{ labels.unread }} {{ $i.unreadNotificationsCount }}</span>
				<button class="_textButton" @click="readAll">{{ labels.readAll }}</button>
			</div>
			<div v-if="tab === 'interactions'" :class="$style.filters" role="group" :aria-label="i18n.ts.filter">
				<button v-for="item in categories" :key="item.key" class="_button" :aria-pressed="category === item.key" @click="category = item.key">{{ item.label }}</button>
			</div>
			<MkStreamingNotificationsTimeline :key="tab + category" :class="$style.notifications" :excludeTypes="excludeTypes"/>
		</div>
		<div v-else-if="tab === 'directNotes'" class="_gaps">
			<MkInfo>{{ i18n.ts._community.directedInfo }}</MkInfo>
			<MkNotesTimeline :paginator="directNotesPaginator"/>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue';
import XHome from './home.home.vue';
import XGroups from './home.groups.vue';
import {
	availableChatHomeTab,
	buildChatHomeQuery,
	parseChatHomeFilter,
	parseChatHomeFocus,
	parseChatHomeTab,
} from './home.route.js';
import type { ChatConversationFilter } from './history-items.js';
import type { ChatHomeFocusTarget, ChatHomeTab } from './home.route.js';
import type { PageHeaderItem } from '@/types/page-header.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useGlobalEvent } from '@/events.js';
import { useRouter } from '@/router.js';
import { i18n } from '@/i18n.js';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import { Paginator } from '@/utility/paginator.js';
import type { entities } from 'misskey-js';
import MkStreamingNotificationsTimeline from '@/components/MkStreamingNotificationsTimeline.vue';
import MkInfo from '@/components/MkInfo.vue';
import { excludedNotificationTypes } from '@/utility/notification-categories.js';
import { updateCurrentAccount } from '@/accounts.js';
import * as os from '@/os.js';
import { $i } from '@/i.js';

type GroupFocusTarget = ChatHomeFocusTarget | null;

const props = defineProps<{
	tab?: ChatHomeTab;
	filter?: ChatConversationFilter;
	q?: string;
	focus?: ChatHomeFocusTarget;
}>();

const router = useRouter();

const chatAvailable = computed(() => $i?.policies.chatAvailability !== 'unavailable');
const tab = ref<ChatHomeTab>(availableChatHomeTab(props.tab, chatAvailable.value));
const filter = ref<ChatConversationFilter>(parseChatHomeFilter(props.filter));
const q = ref(props.q ?? '');
const groupsFocusTarget = ref<GroupFocusTarget>(parseChatHomeFocus(props.focus));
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

const labels = i18n.ts._communityContent;
const requests = computed(() => summary.value.invitations + summary.value.pendingRequests);
const category = ref('interactions');
const categories = [
	{ key: 'interactions', label: i18n.ts.all },
	{ key: 'comments', label: i18n.ts._community.comment },
	{ key: 'mentions', label: i18n.ts._community.mentions },
	{ key: 'likes', label: i18n.ts._community.likes },
	{ key: 'reposts', label: i18n.ts._community.reposts },
	{ key: 'followers', label: labels.followers },
];
const excludeTypes = computed(() => excludedNotificationTypes(tab.value === 'notifications' ? 'system' : category.value));
const directNotesPaginator = markRaw(new Paginator('notes/mentions', {
	limit: 10,
	params: { visibility: 'specified' },
}));

const headerActions = computed<PageHeaderItem[]>(() => {
	if (tab.value === 'conversation' && $i?.policies.chatAvailability === 'available') return [{
		icon: 'ti ti-plus',
		text: i18n.ts._community.startChat,
		handler: startChat,
	}];
	return [];
});

async function readAll() {
	await os.apiWithDialog('notifications/mark-all-as-read', {});
}

async function startChat() {
	const user = await os.selectUser({ includeSelf: false, localOnly: true });
	router.push('/chat/user/:userId', { params: { userId: user.id } });
}

function withCount(label: string, count: number) {
	return count > 0 ? `${label} ${count > 99 ? '99+' : count}` : label;
}

const headerTabs = computed(() => [
	...(chatAvailable.value ? [{
		key: 'conversation',
		title: withCount(labels.chat, summary.value.unreadConversations),
	}] : []),
	{ key: 'interactions', title: i18n.ts._community.interactions },
	{ key: 'notifications', title: i18n.ts.notifications },
	...(tab.value === 'groups' ? [{ key: 'groups', title: i18n.ts._community.groups }] : []),
	...(tab.value === 'directNotes' ? [{ key: 'directNotes', title: i18n.ts._community.directedPosts }] : []),
]);

let syncingRoute = false;

function syncRoute() {
	if (syncingRoute) return;

	const nextQuery = buildChatHomeQuery({
		tab: tab.value,
		filter: filter.value,
		q: q.value,
		focus: groupsFocusTarget.value,
	});

	const currentQuery = buildChatHomeQuery({
		tab: parseChatHomeTab(props.tab),
		filter: parseChatHomeFilter(props.filter),
		q: props.q ?? '',
		focus: parseChatHomeFocus(props.focus),
	});

	if (JSON.stringify(nextQuery) === JSON.stringify(currentQuery)) {
		return;
	}

	syncingRoute = true;
	router.replace(router.currentRoute.value.path === '/my/messages' ? '/my/messages' : '/chat', {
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
	const counts = await misskeyApi('chat/summary', {}).catch(() => null);
	if (!counts || id !== requestId) return;
	summary.value = counts;
	const unread = counts.unreadConversations > 0;
	if ($i?.hasUnreadChatMessages !== unread) updateCurrentAccount({ hasUnreadChatMessages: unread });
}

function openGroups(target: Exclude<GroupFocusTarget, null>) {
	tab.value = 'groups';
	groupsFocusTarget.value = null;
	void nextTick(() => {
		groupsFocusTarget.value = target;
	});
}

let active = false;

function activate() {
	if (!active) void fetchCounts();
	active = true;
}

onMounted(activate);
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

watch(() => props.filter, (value) => {
	filter.value = parseChatHomeFilter(value);
});

watch(() => props.q, (value) => {
	q.value = value ?? '';
});

watch(() => props.focus, (value) => {
	groupsFocusTarget.value = parseChatHomeFocus(value);
});

watch([tab, filter, q, groupsFocusTarget], () => {
	syncRoute();
});

definePage(() => ({
	title: i18n.ts._community.messages,
	icon: 'ti ti-messages',
}));
</script>

<style lang="scss" module>
.shortcuts {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 4px 12px;
	padding: 4px 12px;
	margin-bottom: 12px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-panel);
	font-size: .92em;

	button, a {
		line-height: 42px;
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

.filters {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;

	button {
		padding: 9px 14px;
		border-radius: 18px;
		background: var(--MI_THEME-panel);
		font-size: .9em;

		&[aria-pressed='true'] {
			background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-panel));
			color: var(--MI_THEME-accent);
			font-weight: bold;
		}
	}

	@container (max-width: 460px) {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));

		button {
			padding-inline: 4px;
		}
	}
}

.notifications {
	border-radius: var(--MI-radius);
	overflow: clip;
}
</style>
