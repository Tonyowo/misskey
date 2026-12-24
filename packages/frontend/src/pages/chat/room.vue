<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="frame" :class="$style.frame">
	<ChatHome v-if="split" side :class="$style.list"/>
	<div :class="$style.pane">
		<header :class="$style.bar">
			<button v-if="!split || tab !== 'chat'" type="button" class="_button" :class="$style.tool" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<template v-if="tab === 'chat'">
				<MkA v-if="user" :class="$style.identity" :to="userProfilePath" :title="userChatScopeLabel ?? i18n.ts._messageCenter.viewProfile">
					<MkAvatar v-if="split" :class="$style.portrait" :user="user" :preview="false"/>
					<b class="_nowrap"><MkUserName :user="user"/></b>
					<MkAcct class="_nowrap" :user="user"/>
				</MkA>
				<button v-else-if="room" class="_button" :class="$style.identity" @click="tab = 'details'">
					<img v-if="split && room.avatarUrl" :class="$style.portrait" :src="room.avatarUrl" alt="">
					<b class="_nowrap">{{ room.name }}</b>
					<i v-if="room.isMuted" class="ti ti-bell-off" role="img" :aria-label="i18n.ts._roomDaily.muted"></i>
					<span>{{ i18n.tsx._messageCenter.people({ count: room.memberCount }) }}</span>
				</button>
				<b v-else :class="$style.identity">{{ i18n.ts._communityContent.chat }}</b>
				<button v-if="user || room?.isJoined" class="_button" :class="$style.tool" :aria-label="i18n.ts.search" @click="tab = 'search'"><i class="ti ti-search" aria-hidden="true"></i></button>
				<button v-if="user || room" class="_button" :class="$style.tool" :aria-label="i18n.ts.more" @click="showMenu"><i class="ti ti-dots" aria-hidden="true"></i></button>
			</template>
			<b v-else :class="$style.pageTitle">{{ headerTabs.find(t => t.key === tab)?.title }}</b>
		</header>
		<div v-if="tab === 'chat' && room?.isJoined && room.announcement && dismissed !== room.id + room.announcement" :class="$style.bulletin">
			<button class="_button" :aria-label="i18n.ts._roomDaily.readNotice" @click="tab = 'details'">
				<i class="ti ti-speakerphone" aria-hidden="true"></i>
				<span class="_nowrap">{{ room.announcement }}</span>
			</button>
			<button class="_button" :class="$style.tool" :aria-label="i18n.ts.close" @click="dismissed = room.id + room.announcement"><i class="ti ti-x" aria-hidden="true"></i></button>
		</div>
		<div :class="$style.scroll">
			<PageWithHeader :reversed="tab === 'chat'" :class="$style.page">
				<template #header></template>
				<div v-if="tab === 'chat'" :class="$style.stream">
					<div class="_gaps">
						<div v-if="!initializing && room?.isJoined && pinnedMessage" class="_gaps">
							<div v-if="pinnedMessage" :class="$style.pinnedBox">
								<div :class="$style.pinnedTitle"><i class="ti ti-pin"></i> {{ i18n.ts._communityContent.chatPinGroup }}</div>
								<XMessage
									:message="pinnedMessage"
									:canReply="canUseChatForm && !room?.isSpeakMuted"
									canLocate
									:allowPin="canUseChatForm && !!room?.canPinMessages"
									:isPinned="true"
									@reply="formEl?.replyTo(pinnedMessage)"
									@locate="ensureMessageVisible" @deleted="onDeleted"
									@togglePin="togglePinnedMessage"
									@mentionUser="mentionUser"
								/>
							</div>
						</div>

						<div v-if="initializing">
							<MkLoading/>
						</div>

						<MkError v-else-if="fetchError === 'error'" @retry="initialize()"/>
						<MkResult v-else-if="fetchError === 'notFound'" type="notFound">
							<MkA to="/my/messages">{{ i18n.ts._messageCenter.allChats }}</MkA>
						</MkResult>
						<div v-else-if="room && !room.isJoined">
							<div class="_gaps" style="text-align: center;">
								<div :class="$style.roomHeroAvatar">
									<img v-if="room.avatarUrl" :src="room.avatarUrl" :class="$style.roomHeroAvatarImage" alt="">
									<div v-else :class="$style.roomHeroAvatarFallback">
										<i class="ti ti-users-group"></i>
									</div>
								</div>
								<div>{{ i18n.ts._chat.youAreNotAMemberOfThisRoom }}</div>
								<div v-if="room.description" :class="$style.roomDescription">{{ room.description }}</div>
								<MkInfo v-if="inviteError && inviteError !== roomJoinCta.notice" warn>{{ inviteError }}</MkInfo>
								<MkInfo v-if="requestRejected" warn>{{ i18n.ts._communityContent.requestRejected }}</MkInfo>
								<MkInfo v-if="roomJoinCta.notice">
									{{ roomJoinCta.notice }}
								</MkInfo>
								<div :class="$style.roomActions">
									<MkButton
										v-if="roomJoinCta.action !== 'none'"
										:primary="roomJoinCta.primary"
										rounded
										:disabled="roomJoinCta.disabled || joining"
										@click="handleRoomJoinCta"
									>
										<i :class="roomJoinCta.icon"></i> {{ roomJoinCta.text }}
									</MkButton>
								</div>
							</div>
						</div>

						<div v-else-if="messages.length === 0">
							<div class="_gaps" style="text-align: center;">
								<div>{{ i18n.ts._chat.noMessagesYet }}</div>
								<template v-if="room">
									<div>{{ i18n.ts._chat.inviteUserToChat }}</div>
								</template>
							</div>
						</div>

						<div v-else ref="timelineEl" class="_gaps">
							<div v-if="!canFetchMore && messages.length" :class="$style.stamp">
								{{ firstMessageTime }}
							</div>
							<div v-if="canFetchMore">
								<MkButton :class="$style.more" :wait="moreFetching" primary rounded @click="fetchMore">{{ i18n.ts._groupChat.more }}</MkButton>
							</div>

							<TransitionGroup
								:enterActiveClass="prefer.s.animation ? $style.transition_x_enterActive : ''"
								:leaveActiveClass="prefer.s.animation ? $style.transition_x_leaveActive : ''"
								:enterFromClass="prefer.s.animation ? $style.transition_x_enterFrom : ''"
								:leaveToClass="prefer.s.animation ? $style.transition_x_leaveTo : ''"
								:moveClass="prefer.s.animation ? $style.transition_x_move : ''"
								tag="div" :class="$style.messages"
							>
								<template v-for="item in timeline.toReversed()" :key="item.id">
									<div
										v-if="item.type === 'item'"
										:ref="setMessageRef(item.data.id)" :data-message-id="item.data.id"
										:class="[$style.messageItem, highlightedMessageId === item.data.id ? $style.messageItemHighlighted : null]"
									>
										<XMessage
											:message="item.data" :sources="messageIndex"
											:canReply="canUseChatForm && !room?.isSpeakMuted"
											canLocate
											:ownerId="room?.ownerId"
											:allowPin="canUseChatForm && !!room?.canPinMessages"
											:isPinned="room?.pinnedMessageId === item.data.id"
											@reply="startReply(item.data)"
											@locate="ensureMessageVisible($event, item.data.id)" @deleted="onDeleted"
											@togglePin="togglePinnedMessage"
											@mentionUser="mentionUser"
										/>
									</div>
									<div v-else-if="item.type === 'date'" :class="$style.dateDivider">
										<span><i class="ti ti-chevron-up"></i> {{ item.nextText }}</span>
										<span style="height: 1em; width: 1px; background: var(--MI_THEME-divider);"></span>
										<span>{{ item.prevText }} <i class="ti ti-chevron-down"></i></span>
									</div>
								</template>
							</TransitionGroup>
						</div>

						<MkInfo v-if="$i.policies.chatAvailability !== 'available'" warn>{{ $i.policies.chatAvailability === 'readonly' ? i18n.ts._chat.chatIsReadOnlyForThisAccountOrServer : i18n.ts._chat.chatNotAvailableForThisAccountOrServer }}</MkInfo>
					</div>
				</div>

				<section v-else-if="tab === 'details' && room" :class="$style.details">
					<img v-if="room.avatarUrl" :class="$style.cover" :src="room.avatarUrl" alt="">
					<div :class="$style.summary">
						<img v-if="room.avatarUrl" :src="room.avatarUrl" alt="">
						<div>
							<b>{{ room.name }}</b>
							<div>{{ i18n.tsx._messageCenter.people({ count: room.memberCount }) }}</div>
						</div>
					</div>
					<p>{{ i18n.ts._messageCenter.groupOwner }} · <MkUserName :user="room.owner"/><span v-if="roomRoleLabel"> · {{ i18n.ts.you }} · {{ roomRoleLabel }}</span></p>
					<p v-if="room.description">{{ room.description }}</p>
					<template v-if="room.isJoined && room.announcement">
						<b>{{ i18n.ts._messageCenter.bulletin }}</b>
						<p>{{ room.announcement }}</p>
					</template>
					<div v-if="room.isJoined" :class="$style.memberStrip">
						<MkAvatar v-for="member in members" :key="member.id" :user="member" :class="$style.member" link/>
						<button v-if="room.canInvite && $i.policies.chatAvailability === 'available'" class="_button" :aria-label="i18n.ts.invite" @click="inviteUser()"><i class="ti ti-plus" aria-hidden="true"></i></button>
					</div>
					<button v-if="canMute" role="switch" :aria-checked="!!room.isMuted" :disabled="muting" class="_button" @click="toggleMute">
						<i class="ti ti-bell-off" aria-hidden="true"></i>{{ i18n.ts._roomDaily.quiet }}<span :class="$style.switch"></span>
					</button>
					<small v-if="canMute">{{ i18n.ts._roomDaily.muteHint }}</small>
					<button v-if="room.canManageJoinRequests" class="_button" @click="router.push('/my/messages', { query: { tab: 'groups', focus: 'approvals' } })">
						<i class="ti ti-shield-check" aria-hidden="true"></i>{{ i18n.ts._community.approvals }} {{ room.pendingRequestCount || '' }}<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</button>
					<button v-for="item in headerTabs.filter(t => t.key !== 'chat' && t.key !== 'details')" :key="item.key" class="_button" @click="tab = item.key">
						<i :class="item.icon" aria-hidden="true"></i>{{ item.title }}<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</button>
				</section>

				<div v-if="(tab === 'search' || fromSearch) && (user || room?.isJoined)" v-show="tab === 'search'" class="_spacer" style="--MI_SPACER-w: 700px;">
					<XSearch :userId="userId" :roomId="roomId" :deletedIds="deletedMessageIds" @deleted="onDeleted" @locate="ensureMessageVisible"/>
				</div>

				<div v-if="tab === 'members'" class="_spacer" style="--MI_SPACER-w: 700px;">
					<XMembers v-if="room != null" :room="room" @inviteUser="inviteUser" @updated="onRoomUpdated"/>
				</div>

				<div v-else-if="tab === 'info'" class="_spacer" style="--MI_SPACER-w: 700px;">
					<XInfo v-if="room != null" :room="room" @updated="onRoomUpdated"/>
				</div>

				<template #footer>
					<MkInfo v-if="tab === 'chat' && room?.isJoined && room.isPaused" role="status" warn>{{ i18n.ts._roomModeration.paused }}</MkInfo>
					<MkInfo v-if="tab === 'chat' && user && !canUseChatForm && $i.policies.chatAvailability === 'available'" role="status" warn>{{ userChatScopeLabel ?? i18n.ts._communityContent.chatForbidden }}</MkInfo>
					<div v-if="tab === 'chat'" :class="$style.footer">
						<div :class="$style.composer">
							<Transition name="fade">
								<div v-show="showIndicator || awayFromLatest || returnStack.length || fromSearch" :class="$style.new">
									<button v-if="returnStack.length" class="_button" :class="[$style.newButton, $style.returnButton]" @click="returnToReply">
										{{ i18n.ts._messageCenter.returnToReply }}
									</button>
									<button v-else-if="fromSearch" class="_button" :class="[$style.newButton, $style.returnButton]" @click="tab = 'search'; fromSearch = false">{{ i18n.ts._messageCenter.backToResults }}</button>
									<button v-if="showIndicator || awayFromLatest" class="_buttonPrimary" :class="$style.newButton" @click="onIndicatorClick">
										<i class="ti ti-arrow-down" aria-hidden="true" :class="$style.newIcon"></i>{{ showIndicator ? i18n.ts._chat.newMessage : i18n.ts._messageCenter.jumpLatest }}
									</button>
								</div>
							</Transition>
							<MkInfo v-if="room?.isSpeakMuted" role="status" warn>{{ speakMuteNotice }}</MkInfo>
							<XForm v-if="canUseChatForm && initialized && (user || room)" :key="user ? 'user:' + user.id : 'room:' + room?.id" ref="formEl" :user="user" :room="room" :class="$style.form" @confirmed="onMessage" @permissionChanged="refreshPermission"/>
						</div>
					</div>
				</template>
			</PageWithHeader>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { lang } from '@@/js/config.js';
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { getScrollContainer } from '@@/js/scroll.js';
import XMessage from './XMessage.vue';
import XForm from './room.form.vue';
import XSearch from './room.search.vue';
import XMembers from './room.members.vue';
import XInfo from './room.info.vue';
import {
	insertChatMessage,
	emitChatHomeInvalidated,
	emitChatRoomCollectionsInvalidated,
	emitChatRoomUpdated,
} from './state.js';
import type { ComponentPublicInstance } from 'vue';
import type { MenuItem } from '@/types/menu.js';
import ChatHome from './home.vue';
import * as os from '@/os.js';
import { useInterval } from '@@/js/use-interval.js';
import { useStream } from '@/stream.js';
import * as sound from '@/utility/sound.js';
import { i18n } from '@/i18n.js';
import { ensureSignin } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkAcct from '@/components/global/MkAcct.vue';
import { mainRouter, useRouter } from '@/router.js';
import { nearLatest } from './mobile-layout.js';
import { useGlobalEvent } from '@/events.js';
import { makeDateSeparatedTimelineComputedRef } from '@/utility/timeline-date-separate.js';
import { canWriteInDirectChat } from './direct-chat-availability.js';
import { getRoomJoinCta } from './room-join-cta.js';

const $i = ensureSignin();
const router = useRouter();

const props = defineProps<{
	userId?: string;
	roomId?: string;
	inviteCode?: string;
	messageId?: string;
}>();

export type NormalizedChatMessage = Omit<Misskey.entities.ChatMessageLite, 'fromUser' | 'reactions'> & {
	fromUser: Misskey.entities.UserLite;
	reactions: (Misskey.entities.ChatMessageLite['reactions'][number] & {
		user: Misskey.entities.UserLite;
	})[];
};

const requestRejected = ref(false);
let disposed = false;
let roomVersion = 0;
let recheckMembership = false;
let refreshingRoom = false;
const initializing = ref(false);
const initialized = ref(false);
const inviteError = ref<string | null>(null);
const fetchError = ref<'notFound' | 'error' | null>(null);
const moreFetching = ref(false);
const messages = ref<NormalizedChatMessage[]>([]);
const deletedMessageIds = reactive(new Set<string>());
const canFetchMore = ref(false);
const user = ref<Misskey.entities.UserDetailed | null>(null);
const room = ref<Misskey.entities.ChatRoom | null>(null);
const pinnedMessage = ref<Misskey.entities.ChatMessage | null>(null);
const connection = ref<Misskey.IChannelConnection<Misskey.Channels['chatUser']> | Misskey.IChannelConnection<Misskey.Channels['chatRoom']> | null>(null);
const messageIndex = computed(() => new Map(messages.value.map(item => [item.id, item])));
const returnStack = ref<string[]>([]);
const awayFromLatest = ref(false);
const fromSearch = ref(false);
const showIndicator = ref(false);
const timelineEl = useTemplateRef('timelineEl');
const formEl = useTemplateRef<InstanceType<typeof XForm>>('formEl');
const timeline = makeDateSeparatedTimelineComputedRef(messages);
const firstMessageTime = computed(() => {
	const first = messages.value.at(-1);
	if (!first) return '';
	const time = new Date(first.createdAt);
	const day = time.toDateString() === new Date().toDateString() ? i18n.ts.today : time.toLocaleDateString();
	return day + '　' + time.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
});
const isJoinedRoom = computed(() => room.value?.isJoined ?? false);
const handledInviteCodeKey = ref<string | null>(null);
const highlightedMessageId = ref<string | null>(null);
const messageElements = new Map<string, HTMLElement>();
let highlightTimeoutHandle = 0;
const hasApprovalFromOtherUser = ref(false);
const canUseChatForm = computed(() => {
	if (user.value != null) {
		return canWriteInDirectChat({
			myChatAvailability: $i.policies.chatAvailability,
			user: user.value,
			hasApprovalFromOtherUser: hasApprovalFromOtherUser.value,
		});
	}

	return $i.policies.chatAvailability === 'available' && isJoinedRoom.value && !room.value?.isPaused;
});
const speakMuteNotice = computed(() => {
	if (room.value?.isSpeakMuted !== true) return '';

	const parts = [i18n.ts._groupChat.mutedNow];
	if (room.value.speakMutedUntil) {
		parts.push(`${i18n.ts._groupChat.until}${new Date(room.value.speakMutedUntil).toLocaleString(lang)}`);
	}
	if (room.value.speakMuteReason) {
		parts.push(`${i18n.ts._groupChat.reason}${room.value.speakMuteReason}`);
	}

	return parts.join(' ');
});
const roomRoleLabel = computed(() => {
	switch (room.value?.myRole) {
		case 'owner': return i18n.ts._groupChat.owner;
		case 'admin': return i18n.ts._groupChat.admin;
		default: return null;
	}
});
const userChatScopeLabel = computed(() => {
	if (canUseChatForm.value || !user.value?.canChat || user.value.host != null || user.value.isBlocked || user.value.isBlocking) return null;
	switch (user.value.chatScope) {
		case 'followers': return i18n.ts._chat.thisUserAllowsChatOnlyFromFollowers;
		case 'following': return i18n.ts._chat.thisUserAllowsChatOnlyFromFollowing;
		case 'mutual': return i18n.ts._chat.thisUserAllowsChatOnlyFromMutualFollowing;
		case 'none': return i18n.ts._chat.thisUserNotAllowedChatAnyone;
		default: return null;
	}
});
const userProfilePath = computed(() => {
	if (user.value == null) return '/chat';
	return `/@${user.value.username}${user.value.host ? `@${user.value.host}` : ''}`;
});
const roomJoinCta = computed(() => room.value == null ? getRoomJoinCta({
	joinPolicy: 'invite_only',
}, $i.policies.chatAvailability) : getRoomJoinCta(room.value, $i.policies.chatAvailability));

let pendingRead: string | null = null;

function catchUp() {
	const scroller = getScrollContainer(timelineEl.value);
	if (!scroller || locating) return;
	awayFromLatest.value = !nearLatest(scroller.scrollTop);
	if (awayFromLatest.value || !isActivated || window.document.hidden || tab.value !== 'chat') return;
	if (pendingRead) connection.value?.send('read', { id: pendingRead });
	pendingRead = null;
	showIndicator.value = false;
}

watch(timelineEl, (element, _, onCleanup) => {
	const scroller = getScrollContainer(element);
	if (!scroller) return;
	scroller.addEventListener('scroll', catchUp, { passive: true });
	onCleanup(() => scroller.removeEventListener('scroll', catchUp));
	void nextTick(catchUp);
}, { flush: 'post' });

function normalizeMessage(message: Misskey.entities.ChatMessageLite | Misskey.entities.ChatMessage): NormalizedChatMessage {
	return {
		...message,
		replyPreview: message.replyId && deletedMessageIds.has(message.replyId) ? null : message.replyPreview,
		fromUser: message.fromUser ?? (message.fromUserId === $i.id ? $i : user.value!),
		reactions: message.reactions.map(record => ({
			...record,
			user: record.user ?? (message.fromUserId === $i.id ? user.value! : $i),
		})),
	};
}

function belongsToCurrentContext(message: Misskey.entities.ChatMessage) {
	if (props.roomId != null) {
		return message.toRoomId === props.roomId;
	}

	if (props.userId != null) {
		if (message.toRoomId != null || (message.fromUserId !== $i.id && message.toUserId !== $i.id)) return false;
		const otherUserId = message.fromUserId === $i.id ? message.toUserId : message.fromUserId;
		return otherUserId === props.userId;
	}

	return false;
}

function highlightMessage(messageId: string) {
	highlightedMessageId.value = messageId;
	window.clearTimeout(highlightTimeoutHandle);
	highlightTimeoutHandle = window.setTimeout(() => {
		if (highlightedMessageId.value === messageId) {
			highlightedMessageId.value = null;
		}
	}, 2600);
}

function setMessageRef(messageId: string) {
	return (value: Element | ComponentPublicInstance | null) => {
		if (value instanceof HTMLElement) {
			messageElements.set(messageId, value);
		} else {
			messageElements.delete(messageId);
		}
	};
}

async function scrollToMessage(messageId: string) {
	tab.value = 'chat';
	await nextTick();
	const element = messageElements.get(messageId);
	if (element == null) return;

	element.scrollIntoView({
		behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
		block: 'center',
	});
	highlightMessage(messageId);
}

let locating = false;

async function returnToReply() {
	const id = returnStack.value.pop();
	if (id) await scrollToMessage(id);
}

async function ensureMessageVisible(messageId: string, originId?: string) {
	if (!messageId || locating) return;
	locating = true;
	const current = messages.value;
	const startTab = tab.value;
	const valid = () => startTab === tab.value && current === messages.value && !disposed && isActivated && (!props.roomId || room.value?.isJoined);
	try {
		const source = await misskeyApi('chat/messages/show', { messageId });
		if (!valid() || !belongsToCurrentContext(source)) return;
		if (!current.some(message => message.id === messageId)) {
			// Fetch contiguous pages. Inserting just the old message would skip everything
			// between it and the current history cursor on subsequent requests.
			let pages = 0;
			while (valid() && canFetchMore.value && !deletedMessageIds.has(messageId) && !current.some(message => message.id === messageId)) {
				if (pages && pages % 5 === 0) {
					const { canceled } = await os.confirm({ type: 'question', title: i18n.ts._communityContent.chatShowOriginal, text: i18n.ts.loadMore });
					if (canceled || !valid()) return;
				}
				if (!await fetchMore()) return;
				pages++;
			}
		}
		if (!valid()) return;
		if (current.some(message => message.id === messageId)) {
			if (tab.value === 'search') returnStack.value = [];
			if (originId && messageIndex.value.has(originId)) {
				returnStack.value = [...returnStack.value.filter(id => id !== originId && id !== messageId), originId].slice(-12);
			}
			fromSearch.value = tab.value === 'search' || fromSearch.value;
			await scrollToMessage(messageId);
		} else {
			os.toast(i18n.ts._communityContent.chatReplyUnavailable);
		}
	} catch (err) {
		if (!valid()) return;
		if ((err as { code?: string })?.code === 'NO_SUCH_MESSAGE') {
			onDeleted(messageId);
			os.toast(i18n.ts._communityContent.chatReplyUnavailable);
		} else {
			os.toast(i18n.ts._communityContent.failed);
		}
	} finally {
		locating = false;
		if (!disposed && current === messages.value) window.requestAnimationFrame(catchUp);
	}
}

function toFetchError(err: unknown): 'notFound' | 'error' {
	const code = (err as { code?: string } | null)?.code;
	return code === 'NO_SUCH_ROOM' || code === 'NO_SUCH_USER' ? 'notFound' : 'error';
}

async function initialize() {
	const LIMIT = 20;

	if (initializing.value || disposed) return;
	roomVersion++;

	initializing.value = true;
	initialized.value = false;
	canFetchMore.value = false;
	user.value = null;
	room.value = null;
	pinnedMessage.value = null;
	messages.value = [];
	deletedMessageIds.clear();
	returnStack.value = [];
	fromSearch.value = awayFromLatest.value = false;
	showIndicator.value = false;
	pendingRead = null;
	connection.value?.dispose();
	connection.value = null;
	window.document.removeEventListener('visibilitychange', onVisibilitychange);
	fetchError.value = null;

	if (props.userId) {
		const result = await Promise.all([
			misskeyApi('chat/peer', { userId: props.userId }),
			misskeyApi('chat/messages/user-timeline', { userId: props.userId, limit: LIMIT }),
		]).catch(err => {
			fetchError.value = toFetchError(err);
			return null;
		});

		if (disposed || result == null) {
			initializing.value = false;
			return;
		}

		const [{ user: u, hasReplyApproval }, m] = result;
		hasApprovalFromOtherUser.value = hasReplyApproval;

		user.value = u;
		messages.value = m.map(x => normalizeMessage(x));

		if (messages.value.length === LIMIT) {
			canFetchMore.value = true;
		}

		connection.value = useStream().useChannel('chatUser', {
			otherId: user.value.id,
		});
		connection.value.on('message', onMessage);
		connection.value.on('deleted', onDeleted);
		connection.value.on('react', onReact);
		connection.value.on('unreact', onUnreact);
	} else if (props.roomId) {
		const r = await misskeyApi('chat/rooms/show', { roomId: props.roomId }).catch(err => {
			fetchError.value = toFetchError(err);
			return null;
		});
		if (disposed || r == null) {
			initializing.value = false;
			return;
		}

		if ($i.policies.chatAvailability === 'available' && props.inviteCode && !r.isJoined) {
			const inviteKey = `${r.id}:${props.inviteCode}`;
			if (handledInviteCodeKey.value !== inviteKey) {
				handledInviteCodeKey.value = inviteKey;
				inviteError.value = null;
				try {
					await misskeyApi('chat/rooms/invite-links/use', {
						code: props.inviteCode,
						roomId: r.id,
					});
				} catch (err) {
					if (disposed) return;
					const code = (err as { code?: string } | null)?.code;
					if (!code) handledInviteCodeKey.value = null;
					inviteError.value = code === 'INVALID_INVITE_LINK' ? i18n.ts._groupChat.invalidInvite
						: code === 'ROOM_IS_FULL' ? i18n.ts._groupChat.full
						: code === 'BANNED' ? i18n.ts._groupChat.banned
						: i18n.ts.somethingHappened;
				}
			}
		}

		if (disposed) return;
		room.value = r;
		if (r.isJoined) {
			requestRejected.value = false;
			const timeline = await misskeyApi('chat/messages/room-timeline', { roomId: r.id, limit: LIMIT }).catch(err => {
				fetchError.value = toFetchError(err);
				return null;
			});
			if (disposed || timeline == null) {
				initializing.value = false;
				return;
			}

			messages.value = timeline.map(x => normalizeMessage(x));
			canFetchMore.value = messages.value.length === LIMIT;
			await loadPinnedMessage();
			if (disposed) return;

			connection.value = useStream().useChannel('chatRoom', {
				roomId: room.value.id,
			});
			connection.value.on('roomModerated', refreshRoomState);
			connection.value.on('message', onMessage);
			connection.value.on('deleted', onDeleted);
			connection.value.on('react', onReact);
			connection.value.on('unreact', onUnreact);
		}
	}

	window.document.addEventListener('visibilitychange', onVisibilitychange);

	initialized.value = true;
	initializing.value = false;
	if (recheckMembership) {
		recheckMembership = false;
		checkMembership();
	}
}

let isActivated = true;

onActivated(() => {
	isActivated = true;
	void nextTick(catchUp);
});

onDeactivated(() => {
	isActivated = false;
});

let pageRequest: Promise<boolean> | undefined;

function fetchMore() {
	pageRequest ??= fetchHistoryPage().finally(() => {
		pageRequest = undefined;
	});
	return pageRequest;
}

async function fetchHistoryPage() {
	const untilId = messages.value.at(-1)?.id;
	if (moreFetching.value || !untilId || !canFetchMore.value) return false;
	const current = messages.value;
	moreFetching.value = true;
	try {
		const page = { limit: 30, untilId };
		const newMessages = props.userId
			? await misskeyApi('chat/messages/user-timeline', { userId: props.userId, ...page })
			: await misskeyApi('chat/messages/room-timeline', { roomId: room.value!.id, ...page });
		if (disposed || current !== messages.value || (props.roomId && !room.value?.isJoined)) return false;
		const existingIds = new Set(current.map(m => m.id));
		current.push(...newMessages.filter(m => !existingIds.has(m.id) && !deletedMessageIds.has(m.id)).map(x => normalizeMessage(x)));
		canFetchMore.value = newMessages.length === page.limit && current.at(-1)?.id !== untilId;
		return true;
	} catch {
		os.toast(i18n.ts._communityContent.failed);
		return false;
	} finally {
		moreFetching.value = false;
	}
}

let pinVersion = 0;

async function loadPinnedMessage() {
	const version = ++pinVersion;
	const messageId = room.value?.pinnedMessageId;
	if (!room.value?.isJoined || !messageId || deletedMessageIds.has(messageId)) {
		pinnedMessage.value = null;
		return;
	}
	if (pinnedMessage.value?.id !== messageId) pinnedMessage.value = null;
	try {
		const message = await misskeyApi('chat/messages/show', { messageId });
		if (version !== pinVersion || disposed || !room.value?.isJoined || !belongsToCurrentContext(message) || deletedMessageIds.has(messageId)) return;
		if (message.replyId && deletedMessageIds.has(message.replyId)) message.replyPreview = null;
		pinnedMessage.value = message;
	} catch {
		if (version === pinVersion) pinnedMessage.value = null;
	}
}

let directRequest = 0;

async function refreshPermission() {
	if (!props.userId) return refreshRoomState();
	if (!isActivated || disposed || !user.value) return;
	const request = ++directRequest;
	try {
		const updated = await misskeyApi('chat/peer', { userId: props.userId });
		if (!disposed && isActivated && request === directRequest && updated.user.id === user.value?.id) {
			user.value = updated.user;
			hasApprovalFromOtherUser.value = updated.hasReplyApproval;
		}
	} catch {
		// A failed request does not prove a relationship change.
	}
}

// The server remains authoritative, including extensions made while offline.
watch(() => room.value?.speakMutedUntil, (until, _, onCleanup) => {
	if (!until || !room.value?.isSpeakMuted) return;
	const delay = Date.parse(until) - Date.now();
	if (!Number.isFinite(delay) || delay > 2147483000) return;
	const timer = window.setTimeout(() => {
		if (!window.document.hidden && room.value?.isSpeakMuted) void refreshRoomState();
	}, Math.max(0, delay) + 250);
	onCleanup(() => window.clearTimeout(timer));
});

async function refreshRoomState() {
	if (!initialized.value || !isActivated || props.roomId == null || disposed) return;
	if (refreshingRoom) {
		recheckMembership = true;
		return;
	}
	refreshingRoom = true;
	const version = ++roomVersion;

	try {
		const updatedRoom = await misskeyApi('chat/rooms/show', {
			roomId: props.roomId,
		});
		if (version !== roomVersion || disposed || !isActivated) return;
		if (updatedRoom.isJoined && !connection.value) {
			await initialize();
			return;
		}
		if (updatedRoom.isJoined) requestRejected.value = false;
		room.value = updatedRoom;
		emitChatRoomUpdated(updatedRoom.id, updatedRoom);
		if (!updatedRoom.isJoined) {
			returnStack.value = [];
			fromSearch.value = awayFromLatest.value = showIndicator.value = false;
			pendingRead = null;
			connection.value?.dispose();
			connection.value = null;
		}
	} catch {
		// Keep the last known room state until the next refresh.
	} finally {
		refreshingRoom = false;
		if (recheckMembership) {
			recheckMembership = false;
			void refreshRoomState();
		}
	}
}

function onMessage(message: Misskey.entities.ChatMessageLite) {
	if (user.value && message.fromUserId === user.value.id) hasApprovalFromOtherUser.value = true;
	if (deletedMessageIds.has(message.id) || !insertChatMessage(messages.value, normalizeMessage(message), canFetchMore.value)) return;
	if (message.type === 'message' && message.fromUserId !== $i.id &&
		(!room.value?.isMuted || message.mentionAll || message.mentions.includes($i.id))) {
		sound.playMisskeySfx('chatMessage');
	}

	if (room.value != null && message.type === 'system') {
		void refreshRoomState();
	}

	const scroller = getScrollContainer(timelineEl.value);
	if (message.fromUserId !== $i.id && messages.value[0]?.id === message.id) {
		pendingRead = message.id;
		showIndicator.value = true;
	}
	if (scroller && isActivated && !window.document.hidden && tab.value === 'chat' && (message.fromUserId === $i.id || nearLatest(scroller.scrollTop))) {
		if (message.fromUserId === $i.id) void nextTick(onIndicatorClick);
		else void nextTick(catchUp);
	}
}

function onDeleted(id: string) {
	if (deletedMessageIds.has(id)) return;
	deletedMessageIds.add(id);
	returnStack.value = returnStack.value.filter(key => key !== id);
	formEl.value?.replyDeleted(id);
	for (const item of messages.value) {
		if (item.replyId === id) item.replyPreview = null;
	}
	if (pinnedMessage.value?.replyId === id) pinnedMessage.value.replyPreview = null;
	const index = messages.value.findIndex(m => m.id === id);
	if (index !== -1) {
		messages.value.splice(index, 1);
	}

	if (room.value?.pinnedMessageId === id) {
		pinnedMessage.value = null;
		void refreshRoomState();
	}
}

function onReact(ctx: Parameters<Misskey.Channels['chatUser']['events']['react']>[0] | Parameters<Misskey.Channels['chatRoom']['events']['react']>[0]) {
	const message = messages.value.find(m => m.id === ctx.messageId);
	if (message) {
		if (room.value == null) { // 1on1の時はuserは省略される
			message.reactions.push({
				reaction: ctx.reaction,
				user: message.fromUserId === $i.id ? user.value! : $i,
			});
		} else {
			message.reactions.push({
				reaction: ctx.reaction,
				user: ctx.user!,
			});
		}
	}
}

function onUnreact(ctx: Parameters<Misskey.Channels['chatUser']['events']['unreact']>[0] | Parameters<Misskey.Channels['chatRoom']['events']['unreact']>[0]) {
	const message = messages.value.find(m => m.id === ctx.messageId);
	if (message) {
		const index = message.reactions.findIndex(r => r.reaction === ctx.reaction && r.user.id === ctx.user!.id);
		if (index !== -1) {
			message.reactions.splice(index, 1);
		}
	}
}

function startReply(message: NormalizedChatMessage) {
	formEl.value?.replyTo(message);
	if (messages.value[0]?.id === message.id) void nextTick(onIndicatorClick);
}

function onIndicatorClick() {
	const scroller = getScrollContainer(timelineEl.value);
	if (!scroller) return;
	returnStack.value = [];
	fromSearch.value = false;
	scroller.scrollTop = 0;
	catchUp();
}

async function mentionUser(user: Misskey.entities.UserLite) {
	tab.value = 'chat';
	await nextTick();
	formEl.value?.mentionUser(user);
}

function checkMembership() {
	if (!window.document.hidden && room.value && !room.value.isJoined) void refreshRoomState();
}

// A disconnect can skip deletion events. Revalidate just the quoted
// sources in the same conversation, without marking newer messages read.
let refreshingReplies = false;
let refreshAgain = false;

async function refreshReplies() {
	if (disposed || !isActivated || !initialized.value || window.document.hidden) return;
	if (refreshingReplies) {
		refreshAgain = true;
		return;
	}
	refreshingReplies = true;
	const current = messages.value;
	try {
		await refreshPermission();
		const valid = () => !disposed && isActivated && current === messages.value && (!props.roomId || room.value?.isJoined);
		if (!valid()) return;
		formEl.value?.refreshReply();
		const sources = new Set<string>();
		for (const item of [pinnedMessage.value, ...current]) {
			if (item?.replyId && item.replyPreview) sources.add(item.replyId);
		}
		const ids = [...sources];
		for (let i = 0; i < ids.length && valid(); i += 100) {
			const messageIds = ids.slice(i, i + 100);
			const page = { messageIds, limit: messageIds.length };
			const found = props.userId
				? await misskeyApi('chat/messages/user-timeline', { userId: props.userId, ...page })
				: await misskeyApi('chat/messages/room-timeline', { roomId: props.roomId!, ...page });
			if (!valid() || found.some(item => !messageIds.includes(item.id))) return;
			const present = new Set(found.map(item => item.id));
			for (const id of messageIds) {
				if (!present.has(id)) onDeleted(id);
			}
		}
	} catch {
		// A failed membership or history check is not evidence of deletion.
	} finally {
		refreshingReplies = false;
		if (refreshAgain) {
			refreshAgain = false;
			void refreshReplies();
		}
	}
}

function onVisibilitychange() {
	void refreshReplies();
	catchUp();
}

useInterval(() => {
	if (!isActivated || refreshingRoom) return;
	if (room.value?.joinRequestExists) checkMembership();
	else if (room.value?.isPaused || room.value?.isSpeakMuted || (user.value && !canUseChatForm.value && $i.policies.chatAvailability === 'available')) void refreshPermission();
}, 30000, { immediate: false, afterMounted: true });

useGlobalEvent('chatJoinRequestResolved', ({ roomId, accepted }) => {
	if (props.roomId !== roomId) return;
	requestRejected.value = !accepted;
	if (initializing.value) {
		recheckMembership = true;
		return;
	}
	if (isActivated && !window.document.hidden) void refreshRoomState();
});

onMounted(() => {
	window.addEventListener('online', refreshReplies);
	useStream().on('_connected_', refreshReplies);
	initialize();
});

onActivated(() => {
	if (!initialized.value) {
		initialize();
	} else {
		void refreshReplies();
	}
});

onBeforeUnmount(() => {
	disposed = true;
	window.removeEventListener('online', refreshReplies);
	useStream().off('_connected_', refreshReplies);
	connection.value?.dispose();
	window.document.removeEventListener('visibilitychange', onVisibilitychange);
	window.clearTimeout(highlightTimeoutHandle);
});

async function inviteUser(onInvited?: (invitation: Misskey.entities.ChatRoomInvitation) => Promise<void> | void) {
	if (room.value == null) return;

	const invitee = await os.selectUser({ includeSelf: false, localOnly: true });
	const invitation = await os.apiWithDialog('chat/rooms/invitations/create', {
		roomId: room.value.id,
		userId: invitee.id,
	}, undefined, {
		'cf4f7a0e-18fe-46b5-b768-9950defa1681': {
			title: i18n.ts._groupChat.invite,
			text: i18n.ts._groupChat.alreadyInvited,
		},
		'09d36d36-2eff-49cf-ad9c-714f2f22f061': {
			title: i18n.ts._groupChat.invite,
			text: i18n.ts._groupChat.alreadyMember,
		},
		'2fe10100-3628-4960-a8ca-2d7f1996758f': {
			title: i18n.ts._groupChat.invite,
			text: i18n.ts._groupChat.full,
		},
		'f24758f4-d12e-47f9-86d2-95a4d1c78029': {
			title: i18n.ts._groupChat.invite,
			text: i18n.ts._groupChat.self,
		},
	});

	emitChatRoomCollectionsInvalidated(room.value.id, ['invitations']);
	emitChatHomeInvalidated({
		reason: 'room-invitation-created',
		roomId: room.value.id,
		scopes: ['invitations'],
	});

	await onInvited?.(invitation);
}

async function requestToJoinRoom() {
	if (room.value == null || room.value.isJoined) return;

	const { canceled, result } = await os.inputText({
		title: i18n.ts._groupChat.joinRequest,
		text: i18n.ts._groupChat.requestReason,
		maxLength: 1024,
	});
	if (canceled || disposed || !room.value || room.value.isJoined || room.value.joinRequestExists) return;

	requestRejected.value = false;
	await os.apiWithDialog('chat/rooms/requests/create', {
		roomId: room.value.id,
		message: result ?? undefined,
	}, undefined, {
		'41333c6f-0e26-46d7-8f2b-c47f714b4d87': {
			title: i18n.ts._groupChat.joinRequest,
			text: i18n.ts._groupChat.selfRequest,
		},
		'b304846f-e151-434c-88a5-f3961473f679': {
			title: i18n.ts._groupChat.joinRequest,
			text: i18n.ts._groupChat.alreadyJoined,
		},
		'e4c83205-738b-4ee5-89fc-7c0b7081e609': {
			title: i18n.ts._groupChat.joinRequest,
			text: i18n.ts._groupChat.invitedAlready,
		},
		'7d49d89f-e6d3-4601-a337-5afee4c5501c': {
			title: i18n.ts._groupChat.joinRequest,
			text: i18n.ts._groupChat.inReview,
		},
	});

	if (disposed || !room.value || room.value.isJoined) return;
	room.value = {
		...room.value,
		joinRequestExists: true,
	};
	emitChatRoomUpdated(room.value.id, {
		joinRequestExists: true,
	});
	emitChatRoomCollectionsInvalidated(room.value.id, ['myRequests']);
	emitChatHomeInvalidated({
		reason: 'room-join-request-created',
		roomId: room.value.id,
		scopes: ['myRequests', 'counts'],
	});
	void refreshRoomState();
}

const joining = ref(false);

async function acceptRoomInvitation(roomId: string) {
	await os.apiWithDialog('chat/rooms/join', { roomId });
	emitChatRoomUpdated(roomId, { isJoined: true, invitationExists: false, joinRequestExists: false });
	emitChatRoomCollectionsInvalidated(roomId, ['myInvitations', 'joiningRooms', 'myRequests']);
	emitChatHomeInvalidated({ reason: 'room-joined-from-invitation', roomId, scopes: ['myInvitations', 'joiningRooms', 'myRequests', 'counts'] });
	if (!disposed && room.value?.id === roomId && !room.value.isJoined) await initialize();
}

async function handleRoomJoinCta() {
	if (joining.value || roomJoinCta.value.disabled || !room.value) return;
	joining.value = true;
	roomVersion++;
	try {
		switch (roomJoinCta.value.action) {
			case 'accept': await acceptRoomInvitation(room.value.id); break;
			case 'request': await requestToJoinRoom(); break;
			case 'cancel-request': await cancelJoinRequest(); break;
		}
	} catch {
		// The dialog reports the error. An approval may have won the race.
		await refreshRoomState();
	} finally {
		joining.value = false;
	}
}

async function cancelJoinRequest() {
	if (room.value == null || room.value.isJoined || !room.value.joinRequestExists) return;

	await os.apiWithDialog('chat/rooms/requests/cancel', {
		roomId: room.value.id,
	});

	if (disposed || !room.value || room.value.isJoined) return;
	room.value = {
		...room.value,
		joinRequestExists: false,
	};
	emitChatRoomUpdated(room.value.id, {
		joinRequestExists: false,
	});
	emitChatRoomCollectionsInvalidated(room.value.id, ['myRequests']);
	emitChatHomeInvalidated({
		reason: 'room-join-request-canceled',
		roomId: room.value.id,
		scopes: ['myRequests', 'counts'],
	});
	void refreshRoomState();
}

async function leaveRoom() {
	if (room.value == null) return;

	const roomId = room.value.id;
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		plainText: true,
		okText: i18n.ts._chat.leave,
		text: i18n.tsx._messageCenter.leaveRoomConfirm({ name: room.value.name }),
	});
	if (canceled || room.value?.id !== roomId) return;

	await os.apiWithDialog('chat/rooms/leave', {
		roomId,
	});

	emitChatRoomCollectionsInvalidated(roomId, ['joiningRooms']);
	emitChatHomeInvalidated({
		reason: 'room-left',
		roomId,
		scopes: ['joiningRooms', 'counts'],
	});
	if (room.value?.id === roomId) router.push('/chat');
}

async function togglePinnedMessage(messageId: string | null) {
	if (room.value == null) return;

	const updated = await os.apiWithDialog('chat/rooms/pin-message', {
		roomId: room.value.id,
		messageId,
	});
	room.value = updated;
	await loadPinnedMessage();
}

function onRoomUpdated(updated: Misskey.entities.ChatRoom) {
	room.value = updated;
	emitChatRoomUpdated(updated.id, updated);
}

useGlobalEvent('chatRoomUpdated', ({ roomId, patch }) => {
	if (room.value == null || room.value.id !== roomId) return;

	room.value = {
		...room.value,
		...patch,
	};
});

const frame = useTemplateRef('frame');
const split = ref(false);
onMounted(() => {
	const desktop = window.matchMedia('(min-width: 961px)');
	const update = () => { split.value = desktop.matches && (frame.value?.clientWidth ?? 0) >= 720; };
	const observer = new ResizeObserver(update);
	observer.observe(frame.value!);
	desktop.addEventListener('change', update);
	onBeforeUnmount(() => {
		observer.disconnect();
		desktop.removeEventListener('change', update);
	});
});

function back() {
	if (tab.value !== 'chat') tab.value = 'chat';
	else if (router === mainRouter && window.history.state?.fromConversationList) window.history.back();
	else router.replace('/my/messages');
}

function showMenu(ev: MouseEvent) {
	const menuItems: MenuItem[] = headerTabs.value.filter(item => item.key !== 'chat' && item.key !== 'search').map(item => ({
		text: item.title, icon: item.icon, action: () => { tab.value = item.key; },
	}));

	const peer = user.value;
	if (peer) menuItems.push({
		text: i18n.ts.reportAbuse,
		icon: 'ti ti-flag',
		action: async () => {
			const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkAbuseReportWindow.vue').then(x => x.default), {
				user: peer,
			}, { closed: () => dispose() });
		},
	});

	const target = room.value;
	if (target && canMute.value) menuItems.unshift({
		text: target.isMuted ? i18n.ts._roomDaily.notify : i18n.ts._roomDaily.quiet,
		icon: target.isMuted ? 'ti ti-bell' : 'ti ti-bell-off',
		action: toggleMute,
	});
	if (target && target.ownerId !== $i.id) menuItems.push({
		text: i18n.ts._roomModeration.report,
		icon: 'ti ti-flag',
		action: async () => {
			const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkAbuseReportWindow.vue').then(x => x.default), {
				user: target.owner,
				preview: { text: target.name },
				evidence: { kind: 'content', url: new URL('/chat/room/' + target.id, window.location.origin).href },
			}, { closed: () => dispose() });
		},
	});

	if (room.value && $i.policies.chatAvailability === 'available') {
		if (room.value.canInvite) {
			menuItems.push({
				text: i18n.ts._groupChat.invite,
				icon: 'ti ti-user-plus',
				action: () => {
					inviteUser();
				},
			});
		}

		if (room.value.isJoined && room.value.ownerId !== $i.id) {
			menuItems.push({
				text: i18n.ts._chat.leave,
				danger: true,
				icon: 'ti ti-x',
				action: () => {
					leaveRoom();
				},
			});
		}
	}

	os.popupMenu(menuItems, ev.currentTarget ?? ev.target);
}

const dismissed = ref('');
const canMute = computed(() => room.value?.isJoined && room.value.ownerId !== $i.id && $i.policies.chatAvailability === 'available');
const muting = ref(false);

async function toggleMute() {
	if (muting.value || !room.value?.isJoined) return;
	const roomId = room.value.id;
	const mute = !room.value.isMuted;
	muting.value = true;
	try {
		await os.apiWithDialog('chat/rooms/mute', { roomId, mute });
		emitChatRoomUpdated(roomId, { isMuted: mute });
		os.toast(mute ? i18n.ts._roomDaily.muteHint : i18n.ts._roomDaily.notify);
	} finally {
		muting.value = false;
	}
}

const tab = ref('chat');
const members = ref<Misskey.entities.UserLite[]>([]);
watch([tab, () => room.value?.isJoined], async ([current], _, onCleanup) => {
	if (current !== 'details' || !room.value?.isJoined) return;
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	const { owner, id } = room.value;
	members.value = [owner];
	const list = await misskeyApi('chat/rooms/members', { roomId: id, limit: 5 }, undefined, controller.signal).catch(() => []);
	if (controller.signal.aborted) return;
	members.value = [owner, ...list.flatMap(m => m.user && m.user.id !== owner.id ? [m.user] : [])].slice(0, 5);
});

const headerTabs = computed(() => room.value ? [{
	key: 'chat',
	title: i18n.ts._communityContent.chat,
	icon: 'ti ti-messages',
}, {
	key: 'details',
	title: i18n.ts._messageCenter.details,
	icon: 'ti ti-info-circle',
}, ...(room.value.isJoined ? [{
	key: 'members',
	title: i18n.ts.members,
	icon: 'ti ti-users',
}, {
	key: 'search',
	title: i18n.ts.search,
	icon: 'ti ti-search',
}] : []), {
	key: 'info',
	title: i18n.ts.settings,
	icon: 'ti ti-info-circle',
}] : [{
	key: 'chat',
	title: i18n.ts._communityContent.chat,
	icon: 'ti ti-messages',
}, {
	key: 'search',
	title: i18n.ts.search,
	icon: 'ti ti-search',
}]);

watch(headerTabs, () => {
	if (!headerTabs.value.some(headerTab => headerTab.key === tab.value)) {
		tab.value = 'chat';
	}
}, {
	immediate: true,
});

watch(() => [initialized.value, props.messageId] as const, ([ready, messageId]) => {
	if (!ready || messageId == null) return;
	void ensureMessageVisible(messageId);
}, {
	immediate: true,
});

watch(() => [room.value?.id, room.value?.isJoined, room.value?.pinnedMessageId] as const, () => {
	loadPinnedMessage();
}, {
	immediate: true,
});

definePage(computed(() => {
	if (initialized.value) {
		if (user.value) {
			return {
				userName: user.value,
				title: user.value.name ?? user.value.username,
				avatar: user.value,
			};
		} else if (room.value) {
			return {
				title: room.value.name,
				icon: 'ti ti-users',
			};
		} else {
			return {
				title: i18n.ts._communityContent.chat,
			};
		}
	} else {
		return {
			title: i18n.ts._communityContent.chat,
		};
	}
}));
</script>

<style lang="scss" module>
.transition_x_move,
.transition_x_enterActive,
.transition_x_leaveActive {
	transition: opacity 0.2s cubic-bezier(0,.5,.5,1), transform 0.2s cubic-bezier(0,.5,.5,1) !important;
}
.transition_x_enterFrom,
.transition_x_leaveTo {
	opacity: 0;
	transform: translateY(80px);
}
.transition_x_leaveActive {
	position: absolute;
}

.frame {
	height: 100%;
	display: flex;
	min-height: 0;
	width: 100%;
	max-width: var(--home-chat-width, 1020px);
	margin-inline: auto;
	box-sizing: border-box;
	background: var(--MI_THEME-bg);
	overflow: clip;
	@media (min-width: 961px) {
		height: calc(100% - 16px);
		margin-block-end: 16px;
		border: 1px solid var(--MI_THEME-divider);
		border-top: 0;
		border-radius: 0 0 var(--MI-radius) var(--MI-radius);
		box-shadow: var(--home-shadow);
	}
}

.list {
	flex: 0 0 clamp(284px, 32%, 360px);
	border-inline-end: 1px solid var(--MI_THEME-divider);
}

.pane {
	display: flex;
	flex-direction: column;
	min-width: 0;
	flex: 1;
	container: chat-pane / size;
}

.scroll {
	min-height: 0;
	flex: 1;
	container-type: size;
}

.page { overflow-y: auto; }

.bar, .bulletin, .identity, .tool {
	display: flex;
	align-items: center;
}

.bar, .bulletin {
	flex: none;
	padding-inline: 24px 14px;
	min-height: 68px;
	background: var(--MI_THEME-panel);
	border-bottom: 1px solid var(--MI_THEME-divider);
	box-sizing: border-box;
}

@container chat-pane (max-height: 300px) {
	.bar, .bulletin { min-height: 44px; }
}

.pageTitle { flex: 1; text-align: center; margin-right: 44px; font-size: 1.1rem; }
.tool { flex: none; justify-content: center; width: 44px; height: 44px; font-size: 20px; border-radius: 50%; }
.tool:hover { background: var(--MI_THEME-bg); }

.identity {
	flex: 1;
	min-width: 0;
	gap: 10px;
	min-height: 44px;
	font-size: .92rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	b { font-size: 1.12rem; color: var(--MI_THEME-fg); }
	> span:last-child {
		flex: none;
		max-width: 45%;
		white-space: nowrap;
	}
	> img { border-radius: 12px; object-fit: cover; }
}

.portrait { width: 38px; height: 38px; flex: none; }
.bulletin {
	box-sizing: border-box;
	width: 100%;
	min-height: 44px;
	> button:first-child {
		display: flex;
		align-items: center;
		min-width: 0;
		flex: 1;
		min-height: 44px;
		gap: 8px;
	}
	.tool { font-size: 16px; }
	gap: 10px;
	font-size: .9rem;
	color: var(--MI_THEME-accent);
	white-space: nowrap;
	span { min-width: 0; flex: 1; text-align: start; }
}

.stamp { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: .86rem; text-align: center; }
.stream { padding: 18px 24px; }
.messages { display: grid; grid-template-columns: minmax(0, 1fr); gap: 9px; }

@container (max-width: 580px) {
	.bar { min-height: 56px; padding-inline: 4px; }
	.bulletin { padding-inline: 16px; }
	.stream { padding: 16px 14px; }
	.messages { gap: 6px; }
}

.details {
	background: var(--MI_THEME-panel);
	padding: 0 18px 16px;
	overflow-wrap: anywhere;
	.cover { width: calc(100% + 36px); height: 130px; margin-inline: -18px; object-fit: cover; }
	p { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); white-space: pre-wrap; line-height: 1.7; }
	> button {
		display: flex;
		align-items: center;
		width: 100%;
		min-height: 54px;
		gap: 12px;
		border-top: 1px solid var(--MI_THEME-divider);
		i:first-child { color: var(--MI_THEME-accent); }
		i:last-child { margin-inline-start: auto; }
	}
}

.switch {
	display: flex;
	width: 36px;
	border-radius: 20px;
	padding: 3px;
	margin-inline-start: auto;
	background: var(--MI_THEME-divider);
	&::after {
		content: '';
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: var(--MI_THEME-panel);
		box-shadow: 0 1px 5px var(--MI_THEME-shadow);
	}
	[aria-checked=true] & { justify-content: flex-end; background: var(--MI_THEME-accent); }
}

.memberStrip {
	display: flex;
	gap: 9px;
	flex-wrap: wrap;
	margin-block: 18px;
	.member, button { width: 42px; height: 42px; }
	button { background: var(--MI_THEME-bg); border-radius: 50%; font-size: 20px; }
}

.summary {
	display: flex;
	align-items: center;
	gap: 12px;
	padding-top: 14px;
	img { position: relative; width: 64px; height: 64px; margin-top: -28px; object-fit: cover; border-radius: 16px; border: 4px solid var(--MI_THEME-panel); }
	b { font-size: 1.16rem; }
}

.more {
	margin: 0 auto;
}

.footer {
	width: 100%;
	position: relative;
}

.composer {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
}

.new {
	padding-block: 4px;
	background: var(--MI_THEME-bg);
	text-align: center;
}

@container chat-pane (max-height: 510px) {
	.new { padding-block: 0; }
	.new .newButton { min-height: 34px; }
}

.newButton.returnButton {
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-accent);
	box-shadow: 0 2px 8px var(--MI_THEME-divider);
	margin-inline-end: 6px;
}

.newButton {
	pointer-events: auto;
	display: inline-block;
	margin: 0;
	padding: 0 12px;
	min-height: 44px;
	font-size: 13px;
	border-radius: 22px;
}

.newIcon {
	display: inline-block;
	margin-right: 8px;
}

.roomDescription {
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.roomHeroAvatar {
	width: 88px;
	height: 88px;
	margin: 0 auto;
	border-radius: 999px;
	overflow: hidden;
	box-shadow:
		0 0 0 1px color-mix(in srgb, var(--MI_THEME-divider) 72%, transparent),
		0 12px 28px color(from var(--MI_THEME-shadow) srgb r g b / 0.12);
}

.roomHeroAvatarImage,
.roomHeroAvatarFallback {
	width: 100%;
	height: 100%;
}

.roomHeroAvatarImage {
	display: block;
	object-fit: cover;
}

.roomHeroAvatarFallback {
	display: grid;
	place-items: center;
	font-size: 2rem;
	color: color-mix(in srgb, var(--MI_THEME-fg) 72%, transparent);
	background:
		radial-gradient(circle at top, color(from var(--MI_THEME-accent) srgb r g b / 0.2), transparent 60%),
		color-mix(in srgb, var(--MI_THEME-panel) 82%, var(--MI_THEME-bg) 18%);
}

.roomActions {
	display: flex;
	justify-content: center;
}

.pinnedBox {
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 18px;
	padding: 16px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 92%, var(--MI_THEME-accent) 8%);
}

.pinnedTitle {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-bottom: 12px;
	font-weight: 700;
	color: var(--MI_THEME-accent);
}

.form {
	margin: 0 auto;
	width: 100%;
	max-width: 700px;
}

.messageItem {
	border-radius: 20px;
	scroll-margin: 120px;
	transition: background 0.22s ease, box-shadow 0.22s ease;
}

.messageItemHighlighted {
	background: color(from var(--MI_THEME-accent) srgb r g b / 0.12);
	box-shadow: 0 0 0 1px color(from var(--MI_THEME-accent) srgb r g b / 0.28);
}

.fade-enter-active, .fade-leave-active {
	transition: opacity 0.1s;
}

.fade-enter-from, .fade-leave-to {
	transition: opacity 0.5s;
	opacity: 0;
}

.dateDivider {
	display: flex;
	font-size: 85%;
	align-items: center;
	justify-content: center;
	gap: 0.5em;
	opacity: 0.75;
	border: solid 0.5px var(--MI_THEME-divider);
	border-radius: 999px;
	width: fit-content;
	padding: 0.5em 1em;
	margin: 0 auto;
}
</style>
