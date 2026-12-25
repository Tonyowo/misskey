<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="visibleHistory.length > 0" :class="inbox ? $style.inbox : '_gaps_s'">
	<MkA
		v-for="item in visibleHistory.slice(0, displayLimit)"
		:key="item.id"
		:class="[$style.message, { [$style.selected]: inbox && isSelected(item), [$style.isMe]: item.isMe, [$style.isRead]: item.message.isRead, [$style.isUnread]: item.isUnread }]"
		class="_panel"
		:to="getItemPath(item)"
	>
		<div v-if="item.message.toRoomId" :class="$style.roomAvatar">
			<img v-if="item.message.toRoom?.avatarUrl" :src="item.message.toRoom.avatarUrl" :class="$style.roomAvatarImage" alt="">
			<div v-else :class="$style.roomAvatarFallback">
				<i class="ti ti-users-group"></i>
			</div>
		</div>
		<MkAvatar v-else-if="item.other" :class="$style.messageAvatar" :user="item.other" :indicator="!inbox" :preview="false"/>
		<div v-if="inbox" :class="$style.summary">
			<div :class="$style.line">
				<b class="_nowrap">
					<template v-if="item.message.toRoom"><i class="ti ti-users-group" :class="$style.groupMark" role="img" :aria-label="i18n.ts._community.groupChat"></i> {{ item.message.toRoom.name }}</template>
					<template v-else-if="item.other">
						<MkUserName :user="item.other"/>
						<small v-if="query?.trim()"> <MkAcct :user="item.other"/></small>
					</template>
				</b>
				<i v-if="pins.includes(conversationKey(item))" class="ti ti-pin" role="img" :aria-label="i18n.ts._communityContent.pinned"></i>
				<time :datetime="item.message.createdAt" :title="new Date(item.message.createdAt).toLocaleString()">{{ chatTime(item.message.createdAt) }}</time>
			</div>
			<div :class="$style.line">
				<span class="_nowrap">
					<i v-if="item.message.replyId && !hiddenMessages.has(item.message.id)" class="ti ti-corner-up-left" :aria-label="i18n.ts.reply"></i>
					<span v-if="item.isMe && !isSystemChatMessage(item.message)">{{ i18n.ts.you }}: </span>
					<span v-else-if="shouldShowChatHistorySenderSubline(item.message)">{{ item.message.fromUser.name ?? item.message.fromUser.username }}: </span>
					{{ hiddenMessages.has(item.message.id) ? i18n.ts._communitySafety.hidden : formatChatMessagePreviewText(item.message) }}
				</span>
				<span v-if="item.hasUnreadMention" :class="$style.badgeMention">{{ i18n.ts._community.mentionedMe }}</span>
				<span v-else-if="item.isUnread" :class="$style.dot" role="img" :aria-label="i18n.ts.unread"></span>
				<i v-if="item.message.toRoom?.isMuted" class="ti ti-bell-off" role="img" :aria-label="i18n.ts._chat.muteThisRoom"></i>
				<span v-if="item.message.toRoom?.pendingRequestCount" :title="i18n.ts._community.approvals"><i class="ti ti-shield-check"></i>{{ item.message.toRoom.pendingRequestCount }}</span>
				<button v-if="showActions" type="button" class="_button" :class="$style.menu" :aria-label="i18n.ts.more" @click.stop.prevent="showItemMenu($event, item)"><i class="ti ti-dots" aria-hidden="true"></i></button>
			</div>
		</div>
		<div v-else :class="$style.messageBody">
			<header v-if="item.message.toRoom" :class="$style.messageHeader">
				<div :class="$style.messageHeaderMain">
					<span :class="$style.messageHeaderName"><i class="ti ti-users"></i> {{ item.message.toRoom.name }}</span>
					<div :class="$style.badges">
						<span :class="$style.badge">
							<i class="ti ti-users"></i>
							{{ item.message.toRoom.memberCount }}
						</span>
						<span v-if="item.hasUnreadMention" :class="[$style.badge, $style.badgeMention]">{{ i18n.ts._community.mentionedMe }}</span>
						<span v-else-if="item.isUnread" :class="[$style.badge, $style.badgeUnread]">{{ i18n.ts.unread }}</span>
						<span v-if="item.message.toRoom.isMuted" :class="$style.badge" :title="i18n.ts._chat.muteThisRoom">
							<i class="ti ti-bell-off"></i>
						</span>
						<span v-if="(item.message.toRoom.pendingRequestCount ?? 0) > 0" :class="[$style.badge, $style.badgeWarn]">
							<i class="ti ti-shield-check"></i>
							{{ item.message.toRoom.pendingRequestCount }}
						</span>
					</div>
				</div>
				<div :class="$style.messageHeaderAside">
					<i v-if="pins.includes(conversationKey(item))" class="ti ti-pin" role="img" :aria-label="i18n.ts._communityContent.pinned" style="color: var(--MI_THEME-accent);"></i>
					<MkTime :time="item.message.createdAt" :class="$style.messageHeaderTime"/>
					<MkButton
						v-if="showActions"
						:aria-label="i18n.ts.more"
						iconOnly
						small
						rounded
						transparent
						:class="$style.messageMenuButton"
						@click.stop.prevent="showItemMenu($event, item)"
					><i class="ti ti-dots"></i></MkButton>
				</div>
			</header>
			<header v-else :class="$style.messageHeader">
				<div :class="$style.messageHeaderMain">
					<MkUserName :class="$style.messageHeaderName" :user="item.other!"/>
					<MkAcct :class="$style.messageHeaderUsername" :user="item.other!"/>
					<span v-if="item.isUnread" :class="[$style.badge, $style.badgeUnread]">{{ i18n.ts.unread }}</span>
				</div>
				<div :class="$style.messageHeaderAside">
					<i v-if="pins.includes(conversationKey(item))" class="ti ti-pin" role="img" :aria-label="i18n.ts._communityContent.pinned" style="color: var(--MI_THEME-accent);"></i>
					<MkTime :time="item.message.createdAt" :class="$style.messageHeaderTime"/>
					<MkButton
						v-if="showActions"
						:aria-label="i18n.ts.more"
						iconOnly
						small
						rounded
						transparent
						:class="$style.messageMenuButton"
						@click.stop.prevent="showItemMenu($event, item)"
					><i class="ti ti-dots"></i></MkButton>
				</div>
			</header>
			<div v-if="shouldShowChatHistorySenderSubline(item.message)" :class="$style.messageSubline">
				{{ item.message.fromUser.name ?? item.message.fromUser.username }}
			</div>
			<div :class="$style.messageBodyText">
				<span v-if="item.hasUnreadMention" :class="$style.mentionPreview">{{ i18n.ts._community.mentionedMe }}</span>
				<span v-if="item.isMe && !isSystemChatMessage(item.message)" :class="$style.youSaid">{{ i18n.ts.you }}:</span>
				{{ hiddenMessages.has(item.message.id) ? i18n.ts._communitySafety.hidden : formatChatMessagePreviewText(item.message) }}
			</div>
		</div>
	</MkA>
	<MkButton v-if="displayLimit < visibleHistory.length" rounded @click="displayLimit += 100">{{ i18n.ts.loadMore }}</MkButton>
</div>
<div v-if="fetchError && !initializing" class="_gaps_s">
	<MkInfo warn>{{ i18n.ts._community.chatHistoryFailed }}</MkInfo>
	<div class="_buttons">
		<MkButton rounded @click="fetchHistory"><i class="ti ti-refresh"></i> {{ i18n.ts.retry }}</MkButton>
	</div>
</div>
<MkResult v-else-if="!initializing && !query?.trim() && filteredHistory.length === 0" type="empty" emptyIcon="ti-messages" :text="emptyTitle">
	<button v-if="emptyActionLabel" type="button" class="_button _link" @click="emit('emptyAction')">{{ emptyActionLabel }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
</MkResult>
<MkLoading v-if="initializing"/>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useInterval } from '@@/js/use-interval.js';
import type { ChatConversationFilter, ChatHistoryItem, ChatHistoryStats } from '@/pages/chat/history-items.js';
import { collectChatHistory, conversationKey, filterChatHistoryItems, getChatHistoryStats, pinnedFirst } from '@/pages/chat/history-items.js';
import { emitChatHomeInvalidated, emitChatRoomUpdated } from '@/pages/chat/state.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { hideList } from '@/utility/temporary-hide.js';
import { formatChatMessagePreviewText, isSystemChatMessage, shouldShowChatHistorySenderSubline } from '@/utility/chat-system-event-text.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { ensureSignin } from '@/i.js';
import { useGlobalEvent } from '@/events.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { useRouter } from '@/router.js';

const $i = ensureSignin();
const router = useRouter();
const hiddenMessages = computed(() => new Set(hideList()?.rules.value.filter(rule => rule.kind === 'message').map(rule => rule.value)));

type ChatHistoryViewItem = ChatHistoryItem & {
	isUnread: boolean;
	hasUnreadMention: boolean;
	mentionMessageId: string | null;
};

const props = withDefaults(defineProps<{
	inbox?: boolean;
	query?: string;
	filter?: ChatConversationFilter;
	showActions?: boolean;
	emptyActionLabel?: string;
}>(), {
	filter: 'all',
	showActions: true,
	emptyActionLabel: undefined,
});

const emit = defineEmits<{
	(ev: 'loadFailed'): void;
	(ev: 'stats', stats: ChatHistoryStats): void;
	(ev: 'matches', value: boolean): void;
	(ev: 'emptyAction'): void;
	(ev: 'action', payload: {
		type: 'muteRoom' | 'unmuteRoom' | 'open';
		item: ChatHistoryItem;
	}): void;
}>();

const emptyTitle = computed(() => {
	switch (props.filter) {
		case 'unread': return i18n.ts._messageCenter.noUnread;
		case 'direct': return i18n.ts._messageCenter.noDirect;
		case 'group': return i18n.ts._messageCenter.noGroup;
		default: return i18n.ts._viewFeedback.chatEmpty;
	}
});

const pinKey = `chatPins:${$i.id}` as const;
const pins = ref<string[]>([]);

function readPins(): string[] {
	const data: unknown = miLocalStorage.getItemAsJson(pinKey);
	return Array.isArray(data) ? data.filter(key => typeof key === 'string') : [];
}

function togglePin(key: string) {
	try {
		const current = readPins();
		const next = current.includes(key) ? current.filter(k => k !== key) : [...current, key];
		miLocalStorage.setItemAsJson(pinKey, next);
		pins.value = next;
		applyFilter();
	} catch {
		void os.alert({ type: 'error', text: i18n.ts._communitySearch.storageError });
	}
}

const displayLimit = ref(100);
watch([() => props.filter, () => props.query], () => { displayLimit.value = 100; });
const conversationItems = ref<ChatHistoryItem[]>([]);
const filteredHistory = ref<ChatHistoryViewItem[]>([]);
const visibleHistory = computed(() => {
	const query = props.query?.trim().replace(/^@/, '').toLowerCase();
	if (!query) return props.query?.trim() ? [] : filteredHistory.value;
	return conversationItems.value.filter(item => item.other && !item.message.toRoomId &&
		[item.other.username, item.other.name].some(value => value?.toLowerCase().includes(query))).map(decorateItem);
});

watch(() => visibleHistory.value.length > 0, matches => emit('matches', matches), { immediate: true });

const initializing = ref(true);
const fetching = ref(false);
const fetchError = ref(false);

function decorateItem(item: ChatHistoryItem): ChatHistoryViewItem {
	return {
		...item,
		isUnread: item.message.isRead === false,
		hasUnreadMention: item.message.hasUnreadMention === true,
		mentionMessageId: item.message.mentionMessageId ?? null,
	};
}

const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const day = new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric' });

function chatTime(value: string) {
	const date = new Date(value);
	return (date.toDateString() === new Date().toDateString() ? clock : day).format(date);
}

function isSelected(item: ChatHistoryViewItem) {
	const params = router.currentRef.value.props;
	return item.message.toRoomId ? params.get('roomId') === item.message.toRoomId : !!item.other && params.get('userId') === item.other.id;
}

function getItemPath(item: ChatHistoryViewItem) {
	if (item.message.toRoomId) {
		const query = item.hasUnreadMention && item.mentionMessageId != null ? `?messageId=${encodeURIComponent(item.mentionMessageId)}` : '';
		return `/chat/room/${item.message.toRoomId}${query}`;
	}

	return `/chat/user/${item.other!.id}`;
}

function applyFilter() {
	filteredHistory.value = pinnedFirst(filterChatHistoryItems(conversationItems.value, props.filter), pins.value).map(decorateItem);
	emit('stats', getChatHistoryStats(conversationItems.value));
}

let refreshQueued = false;

async function fetchHistory() {
	if (fetching.value) {
		refreshQueued = true;
		return;
	}
	refreshQueued = false;

	fetching.value = true;
	fetchError.value = false;

	try {
		const load = (room: boolean) => collectChatHistory(
			untilId => misskeyApi('chat/history', { room, limit: 100, untilId }),
			$i.id, () => isActivated,
		);
		const [userMessages, roomMessages] = await Promise.all([load(false), load(true)]);
		if (!isActivated) return;

		conversationItems.value = [...userMessages, ...roomMessages]
			.toSorted((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
			.map(m => ({
				id: m.id,
				message: m,
				other: (!('room' in m) || m.room == null) ? (m.fromUserId === $i.id ? m.toUser : m.fromUser) : null,
				isMe: m.fromUserId === $i.id,
			}));
		applyFilter();
	} catch {
		fetchError.value = true;
		emit('loadFailed');
	} finally {
		fetching.value = false;
		initializing.value = false;
		if (refreshQueued && isActivated) void fetchHistory();
	}
}

async function toggleRoomMute(item: ChatHistoryItem) {
	if (item.message.toRoomId == null || item.message.toRoom == null) return;

	const mute = !(item.message.toRoom.isMuted ?? false);
	await os.apiWithDialog('chat/rooms/mute', {
		roomId: item.message.toRoomId,
		mute,
	});

	conversationItems.value = conversationItems.value.map(historyItem => historyItem.message.toRoomId === item.message.toRoomId ? {
		...historyItem,
		message: {
			...historyItem.message,
			toRoom: historyItem.message.toRoom ? {
				...historyItem.message.toRoom,
				isMuted: mute,
			} : historyItem.message.toRoom,
		},
	} : historyItem);
	applyFilter();
	emitChatRoomUpdated(item.message.toRoomId, {
		isMuted: mute,
	});
	emitChatHomeInvalidated({
		reason: mute ? 'chat-room-muted-from-history-item' : 'chat-room-unmuted-from-history-item',
		roomId: item.message.toRoomId,
	});
	emit('action', {
		type: mute ? 'muteRoom' : 'unmuteRoom',
		item,
	});
}

function showItemMenu(ev: MouseEvent, item: ChatHistoryItem) {
	const key = conversationKey(item);
	const pinned = pins.value.includes(key);
	const menu = [{
		text: pinned ? i18n.ts._communityContent.unpin : i18n.ts._communityContent.pin,
		icon: pinned ? 'ti ti-pinned-off' : 'ti ti-pin',
		action: () => togglePin(key),
	}, {
			text: i18n.ts.details,
			icon: 'ti ti-arrow-right',
			action: () => {
				if (item.message.toRoomId) {
					router.push('/chat/room/:roomId', {
						params: {
							roomId: item.message.toRoomId,
						},
					});
				} else if (item.other) {
					router.push('/chat/user/:userId', {
						params: {
							userId: item.other.id,
						},
					});
				}
				emit('action', {
					type: 'open',
					item,
				});
			},
		}];

	if ($i.policies.chatAvailability === 'available' && item.message.toRoomId != null && item.message.toRoom != null) {
		menu.push({
			text: item.message.toRoom.isMuted ? i18n.tsx.unmuteX({ x: item.message.toRoom.name }) : i18n.tsx.muteX({ x: item.message.toRoom.name }),
			icon: item.message.toRoom.isMuted ? 'ti ti-bell' : 'ti ti-bell-off',
			action: () => { void toggleRoomMute(item); },
		});
	}

	os.popupMenu(menu, ev.currentTarget ?? ev.target);
}

let isActivated = false;

function activate() {
	try {
		pins.value = readPins();
	} catch {
		pins.value = [];
	}
	if (isActivated) return;
	isActivated = true;
	void fetchHistory();
}

function onVisible() {
	if (!props.inbox && isActivated && !window.document.hidden) void fetchHistory();
}

onMounted(() => {
	window.document.addEventListener('visibilitychange', onVisible);
	activate();
});
onBeforeUnmount(() => window.document.removeEventListener('visibilitychange', onVisible));
onActivated(activate);

function deactivate() {
	isActivated = false;
}

onDeactivated(deactivate);
onBeforeUnmount(deactivate);

useInterval(() => {
	// Prefer event-driven refreshes; keep a low-frequency poll as a safety net.
	if (!window.document.hidden && isActivated) {
		void fetchHistory();
	}
}, 1000 * 30, {
	immediate: false,
	afterMounted: true,
});

useGlobalEvent('chatHomeInvalidated', () => {
	if (isActivated) void fetchHistory();
});

useGlobalEvent('chatRoomUpdated', ({ roomId, patch }) => {
	conversationItems.value = conversationItems.value.map(item => item.message.toRoomId === roomId ? {
		...item,
		message: {
			...item.message,
			toRoom: item.message.toRoom ? {
				...item.message.toRoom,
				...patch,
			} : item.message.toRoom,
		},
	} : item);
	applyFilter();
});

watch(() => props.filter, () => {
	applyFilter();
});
</script>

<style lang="scss" module>
.groupMark {
	color: var(--MI_THEME-accent);
	font-size: .95em;
	margin-inline-end: 2px;
}

.message {
	position: relative;
	display: flex;
	align-items: flex-start;
	gap: 16px;
	padding: 16px 18px;
	border: 1px solid color-mix(in srgb, var(--MI_THEME-divider) 72%, transparent);
	transition: border-color 0.18s ease, background 0.18s ease;
	content-visibility: auto;
	contain-intrinsic-size: 92px;

	&:hover {
		text-decoration: none;
		border-color: color(from var(--MI_THEME-accent) srgb r g b / 0.22);
		background: color-mix(in srgb, var(--MI_THEME-panel) 92%, var(--MI_THEME-bg) 8%);
	}

	&.isUnread {
		background:
			linear-gradient(90deg, color(from var(--MI_THEME-accent) srgb r g b / 0.08), transparent 22%),
			color-mix(in srgb, var(--MI_THEME-panel) 94%, var(--MI_THEME-bg) 6%);
		border-color: color(from var(--MI_THEME-accent) srgb r g b / 0.28);
		box-shadow: 0 10px 24px color(from var(--MI_THEME-shadow) srgb r g b / 0.08);
	}

	&.isRead,
	&.isMe {
		background: color-mix(in srgb, var(--MI_THEME-panel) 96%, var(--MI_THEME-bg) 4%);
	}
}

@container (max-width: 500px) {
	.message {
		gap: 12px;
		padding: 14px 14px;
	}
}

.messageAvatar {
	width: 48px;
	height: 48px;
	flex-shrink: 0;
}

.roomAvatar {
	width: 48px;
	height: 48px;
	flex-shrink: 0;
	border-radius: 999px;
	overflow: hidden;
	box-shadow: 0 0 0 2px color(from var(--MI_THEME-panel) srgb r g b / 0.92);
}

.roomAvatarImage,
.roomAvatarFallback {
	width: 100%;
	height: 100%;
}

.roomAvatarImage {
	display: block;
	object-fit: cover;
}

.roomAvatarFallback {
	display: grid;
	place-items: center;
	font-size: 1.25rem;
	color: color-mix(in srgb, var(--MI_THEME-fg) 72%, transparent);
	background:
		radial-gradient(circle at top, color(from var(--MI_THEME-accent) srgb r g b / 0.18), transparent 58%),
		color-mix(in srgb, var(--MI_THEME-panel) 82%, var(--MI_THEME-bg) 18%);
}

@container (max-width: 500px) {
	.messageAvatar,
	.roomAvatar {
		width: 42px;
		height: 42px;
	}
}

.messageBody {
	flex: 1;
	min-width: 0;
}

.messageHeader {
	display: flex;
	align-items: flex-start;
	gap: 12px;
	margin-bottom: 4px;
}

.messageHeaderMain {
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
	flex: 1;
}

.messageHeaderAside {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin-left: auto;
	flex-shrink: 0;
}

.messageHeaderTime {
	white-space: nowrap;
	font-size: 0.9em;
}

.messageHeaderName {
	margin: 0;
	padding: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	font-size: 1em;
	font-weight: 700;
}

.messageHeaderUsername {
	margin: 0;
}

.messageMenuButton {
	color: color-mix(in srgb, var(--MI_THEME-fg) 66%, transparent);
}

.messageSubline {
	font-size: 0.85rem;
	color: color-mix(in srgb, var(--MI_THEME-fg) 66%, transparent);
	margin-bottom: 4px;
}

.messageBodyText {
	overflow: hidden;
	overflow-wrap: break-word;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	line-height: 1.5;
	font-size: 0.98rem;
	color: color-mix(in srgb, var(--MI_THEME-fg) 90%, transparent);
}

.youSaid {
	font-weight: 700;
	margin-right: 0.45em;
}

.mentionPreview {
	color: var(--MI_THEME-mentionMe);
	font-weight: 700;
	margin-right: 0.45em;
}

.badges {
	display: inline-flex;
	flex-wrap: wrap;
	gap: 6px;
}

.badge {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 4px 8px;
	border-radius: 999px;
	font-size: 0.74rem;
	line-height: 1;
	background: color-mix(in srgb, var(--MI_THEME-bg) 78%, var(--MI_THEME-panel) 22%);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 80%, transparent);
}

.badgeUnread {
	color: var(--MI_THEME-indicator);
	border-color: color(from var(--MI_THEME-indicator) srgb r g b / 0.26);
	background: color(from var(--MI_THEME-indicator) srgb r g b / 0.06);
}

.badgeMention {
	color: var(--MI_THEME-mentionMe);
	border-color: color(from var(--MI_THEME-mentionMe) srgb r g b / 0.26);
	background: color(from var(--MI_THEME-mentionMe) srgb r g b / 0.12);
}

.badgeWarn {
	color: var(--MI_THEME-warnText, var(--MI_THEME-warn));
}

.inbox {
	.message {
		align-items: center;
		border: 0;
		box-shadow: none;
		gap: 11px;
		padding: 13px 10px;
		margin-bottom: 4px;
		border-radius: 13px;
		background: transparent;
		contain-intrinsic-size: 74px;
		&:hover { background: var(--MI_THEME-bg); }
		&.isUnread {
			.line:last-child { color: var(--MI_THEME-fg); }
			time { color: var(--MI_THEME-accent); font-weight: 600; }
		}
		&.selected { background: var(--MI_THEME-accentedBg); }
	}

	.roomAvatar, .messageAvatar { width: 48px; height: 48px; }
	.roomAvatar { border-radius: 14px; }
	@media (max-width: 960px) {
		.message { padding-inline: 5px; }
	}
}

.summary {
	min-width: 0;
	flex: 1;
}

.line {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	font-size: .91rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	> :first-child { flex: 1; min-width: 0; }
	b { font-size: 1.06rem; color: var(--MI_THEME-fg); font-weight: 600; }
	time { font-size: .86rem; }
	+ .line { margin-top: 7px; min-height: 20px; }
}

.dot {
	flex: none;
	width: 9px;
	height: 9px;
	border-radius: 50%;
	background: var(--MI_THEME-indicator);
}

.menu {
	height: 32px;
	width: 32px;
	margin: -6px -7px -6px -4px;
	font-size: 16px;
	border-radius: 50%;
	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}
</style>
