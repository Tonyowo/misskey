<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :reversed="tab === 'chat'" :tabs="headerTabs" :actions="headerActions">
	<div v-if="tab === 'chat'" class="_spacer" style="--MI_SPACER-w: 700px;">
		<div class="_gaps">
			<div v-if="!initializing && (user != null || room?.isJoined)" :class="$style.contextCard">
				<div v-if="user != null" :class="$style.contextHeader">
					<MkAvatar :class="$style.contextAvatar" :user="user" :preview="false"/>
					<div :class="$style.contextBody">
						<div :class="$style.contextTitle">{{ user.name ?? user.username }}</div>
						<div :class="$style.contextMeta">
							<MkAcct :user="user"/>
						</div>
						<div :class="$style.contextBadges">
							<span :class="$style.contextBadge">私聊</span>
							<span v-if="userChatScopeLabel" :class="$style.contextBadge">{{ userChatScopeLabel }}</span>
						</div>
					</div>
					<MkA :to="userProfilePath" :class="$style.contextLink">查看主页</MkA>
				</div>

				<div v-else-if="room != null" :class="$style.contextRoom">
					<div :class="$style.contextHeader">
						<div :class="$style.roomHeroAvatar">
							<img v-if="room.avatarUrl" :src="room.avatarUrl" :class="$style.roomHeroAvatarImage" alt="">
							<div v-else :class="$style.roomHeroAvatarFallback">
								<i class="ti ti-users-group"></i>
							</div>
						</div>
						<div :class="$style.contextBody">
							<div :class="$style.contextTitle">{{ room.name }}</div>
							<div :class="$style.contextMeta">
								<span>群主 {{ room.owner.name ?? room.owner.username }}</span>
								<span>{{ room.memberCount }} 人</span>
							</div>
							<div :class="$style.contextBadges">
								<span :class="$style.contextBadge">{{ roomJoinPolicyLabel }}</span>
								<span :class="$style.contextBadge">{{ roomDiscoverabilityLabel }}</span>
								<span v-if="roomRoleLabel" :class="$style.contextBadge">{{ roomRoleLabel }}</span>
							</div>
						</div>
					</div>
					<div v-if="room.description" :class="$style.contextDescription">{{ room.description }}</div>
					<MkFolder v-if="room.announcement" :defaultOpen="false" :canPage="false">
						<template #icon><i class="ti ti-broadcast"></i></template>
						<template #label>群公告</template>
						<div :class="$style.announcementBody">{{ room.announcement }}</div>
					</MkFolder>
				</div>
			</div>

			<div v-if="!initializing && room?.isJoined && pinnedMessage" class="_gaps">
				<div v-if="pinnedMessage" :class="$style.pinnedBox">
					<div :class="$style.pinnedTitle"><i class="ti ti-pin"></i> 置顶消息</div>
					<XMessage
						:message="pinnedMessage"
						:allowPin="room?.canPinMessages ?? false"
						:isPinned="true"
						@togglePin="togglePinnedMessage"
						@mentionUser="mentionUser"
					/>
				</div>
			</div>

			<div v-if="initializing">
				<MkLoading/>
			</div>

			<MkResult v-else-if="fetchError != null" :type="fetchError"/>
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
					<MkInfo v-if="roomJoinCta.notice">
						{{ roomJoinCta.notice }}
					</MkInfo>
					<div :class="$style.roomActions">
						<MkButton
							v-if="roomJoinCta.action !== 'none'"
							:primary="roomJoinCta.primary"
							rounded
							:disabled="roomJoinCta.disabled"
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
					<template v-if="user">
						<div v-if="user.chatScope === 'followers'">{{ i18n.ts._chat.thisUserAllowsChatOnlyFromFollowers }}</div>
						<div v-else-if="user.chatScope === 'following'">{{ i18n.ts._chat.thisUserAllowsChatOnlyFromFollowing }}</div>
						<div v-else-if="user.chatScope === 'mutual'">{{ i18n.ts._chat.thisUserAllowsChatOnlyFromMutualFollowing }}</div>
						<div v-else-if="user.chatScope === 'none'">{{ i18n.ts._chat.thisUserNotAllowedChatAnyone }}</div>
					</template>
					<template v-else-if="room">
						<div>{{ i18n.ts._chat.inviteUserToChat }}</div>
					</template>
				</div>
			</div>

			<div v-else ref="timelineEl" class="_gaps">
				<div v-if="canFetchMore">
					<MkButton :class="$style.more" :wait="moreFetching" primary rounded @click="fetchMore">加载更多</MkButton>
				</div>

				<TransitionGroup
					:enterActiveClass="prefer.s.animation ? $style.transition_x_enterActive : ''"
					:leaveActiveClass="prefer.s.animation ? $style.transition_x_leaveActive : ''"
					:enterFromClass="prefer.s.animation ? $style.transition_x_enterFrom : ''"
					:leaveToClass="prefer.s.animation ? $style.transition_x_leaveTo : ''"
					:moveClass="prefer.s.animation ? $style.transition_x_move : ''"
					tag="div" class="_gaps"
				>
					<template v-for="item in timeline.toReversed()" :key="item.id">
						<div
							v-if="item.type === 'item'"
							:ref="setMessageRef(item.data.id)"
							:class="[$style.messageItem, highlightedMessageId === item.data.id ? $style.messageItemHighlighted : null]"
						>
							<XMessage
								:message="item.data"
								:allowPin="room?.canPinMessages ?? false"
								:isPinned="room?.pinnedMessageId === item.data.id"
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

			<div v-if="user && (!user.canChat || user.host !== null)">
				<MkInfo warn>{{ i18n.ts._chat.chatNotAvailableInOtherAccount }}</MkInfo>
			</div>

			<MkInfo v-if="$i.policies.chatAvailability !== 'available'" warn>{{ $i.policies.chatAvailability === 'readonly' ? i18n.ts._chat.chatIsReadOnlyForThisAccountOrServer : i18n.ts._chat.chatNotAvailableForThisAccountOrServer }}</MkInfo>
		</div>
	</div>

	<div v-else-if="tab === 'search'" class="_spacer" style="--MI_SPACER-w: 700px;">
		<XSearch :userId="userId" :roomId="roomId"/>
	</div>

	<div v-else-if="tab === 'members'" class="_spacer" style="--MI_SPACER-w: 700px;">
		<XMembers v-if="room != null" :room="room" @inviteUser="inviteUser" @updated="onRoomUpdated"/>
	</div>

	<div v-else-if="tab === 'info'" class="_spacer" style="--MI_SPACER-w: 700px;">
		<XInfo v-if="room != null" :room="room" @updated="onRoomUpdated"/>
	</div>

	<template #footer>
		<div v-if="tab === 'chat' && canUseChatForm" :class="$style.footer">
			<div class="_gaps">
				<Transition name="fade">
					<div v-show="showIndicator" :class="$style.new">
						<button class="_buttonPrimary" :class="$style.newButton" @click="onIndicatorClick">
							<i class="ti ti-arrow-down" aria-hidden="true" :class="$style.newIcon"></i>{{ i18n.ts._chat.newMessage }}
						</button>
					</div>
				</Transition>
				<MkInfo v-if="room?.isSpeakMuted" warn>{{ speakMuteNotice }}</MkInfo>
				<XForm v-if="initialized" ref="formEl" :user="user" :room="room" :class="$style.form"/>
			</div>
		</div>
	</template>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, useTemplateRef, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { getScrollContainer } from '@@/js/scroll.js';
import XMessage from './XMessage.vue';
import XForm from './room.form.vue';
import XSearch from './room.search.vue';
import XMembers from './room.members.vue';
import XInfo from './room.info.vue';
import {
	emitChatHomeInvalidated,
	emitChatRoomCollectionsInvalidated,
	emitChatRoomUpdated,
} from './state.js';
import type { ComponentPublicInstance } from 'vue';
import type { MenuItem } from '@/types/menu.js';
import type { PageHeaderItem } from '@/types/page-header.js';
import * as os from '@/os.js';
import { useStream } from '@/stream.js';
import * as sound from '@/utility/sound.js';
import { i18n } from '@/i18n.js';
import { ensureSignin } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkAcct from '@/components/global/MkAcct.vue';
import { useRouter } from '@/router.js';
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

const initializing = ref(false);
const initialized = ref(false);
const fetchError = ref<'notFound' | 'error' | null>(null);
const moreFetching = ref(false);
const messages = ref<NormalizedChatMessage[]>([]);
const canFetchMore = ref(false);
const user = ref<Misskey.entities.UserDetailed | null>(null);
const room = ref<Misskey.entities.ChatRoom | null>(null);
const pinnedMessage = ref<Misskey.entities.ChatMessage | null>(null);
const connection = ref<Misskey.IChannelConnection<Misskey.Channels['chatUser']> | Misskey.IChannelConnection<Misskey.Channels['chatRoom']> | null>(null);
const showIndicator = ref(false);
const timelineEl = useTemplateRef('timelineEl');
const formEl = useTemplateRef<InstanceType<typeof XForm>>('formEl');
const timeline = makeDateSeparatedTimelineComputedRef(messages);
const isJoinedRoom = computed(() => room.value?.isJoined ?? false);
const handledInviteCodeKey = ref<string | null>(null);
const highlightedMessageId = ref<string | null>(null);
const messageElements = new Map<string, HTMLElement>();
let highlightTimeoutHandle = 0;
const hasApprovalFromOtherUser = computed(() => {
	const currentUserId = user.value?.id;
	if (currentUserId == null) return false;
	return messages.value.some(message => message.fromUserId === currentUserId);
});
const canUseChatForm = computed(() => {
	if (user.value != null) {
		return canWriteInDirectChat({
			myChatAvailability: $i.policies.chatAvailability,
			user: user.value,
			hasApprovalFromOtherUser: hasApprovalFromOtherUser.value,
		});
	}

	return $i.policies.chatAvailability === 'available' && isJoinedRoom.value;
});
const speakMuteNotice = computed(() => {
	if (room.value?.isSpeakMuted !== true) return '';

	const parts = ['你已被禁言，当前无法发送消息。'];
	if (room.value.speakMutedUntil) {
		parts.push(`解除时间：${new Date(room.value.speakMutedUntil).toLocaleString('zh-CN')}`);
	}
	if (room.value.speakMuteReason) {
		parts.push(`原因：${room.value.speakMuteReason}`);
	}

	return parts.join(' ');
});
const roomJoinPolicyLabel = computed(() => {
	switch (room.value?.joinPolicy) {
		case 'public': return '公开加入';
		case 'request_required': return '需申请';
		case 'invite_only':
		default: return '仅邀请';
	}
});
const roomDiscoverabilityLabel = computed(() => {
	switch (room.value?.discoverability) {
		case 'public': return '公开可发现';
		case 'unlisted': return '不公开';
		case 'private':
		default: return '私密';
	}
});
const roomRoleLabel = computed(() => {
	switch (room.value?.myRole) {
		case 'owner': return '群主';
		case 'admin': return '管理员';
		default: return null;
	}
});
const userChatScopeLabel = computed(() => {
	switch (user.value?.chatScope) {
		case 'followers': return '仅粉丝可私聊';
		case 'following': return '仅关注可私聊';
		case 'mutual': return '仅互关可私聊';
		case 'none': return '暂不接受私聊';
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
	if (!scroller || !nearLatest(scroller.scrollTop) || !isActivated || window.document.hidden || tab.value !== 'chat') return;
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
		fromUser: message.fromUser ?? (message.fromUserId === $i.id ? $i : user.value!),
		reactions: message.reactions.map(record => ({
			...record,
			user: record.user ?? (message.fromUserId === $i.id ? user.value! : $i),
		})),
	};
}

function sortMessagesByTime(items: NormalizedChatMessage[]) {
	return items.toSorted((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function belongsToCurrentContext(message: Misskey.entities.ChatMessage) {
	if (props.roomId != null) {
		return message.toRoomId === props.roomId;
	}

	if (props.userId != null) {
		if (message.toRoomId != null) return false;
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
	await nextTick();
	const element = messageElements.get(messageId);
	if (element == null) return;

	tab.value = 'chat';
	element.scrollIntoView({
		behavior: 'smooth',
		block: 'center',
	});
	highlightMessage(messageId);
}

async function ensureMessageVisible(messageId: string) {
	if (!messageId) return;

	const existing = messages.value.find(message => message.id === messageId);
	if (existing != null) {
		await scrollToMessage(messageId);
		return;
	}

	try {
		const message = await misskeyApi('chat/messages/show', {
			messageId,
		});
		if (!belongsToCurrentContext(message)) return;

		messages.value = sortMessagesByTime([...messages.value, normalizeMessage(message)]);
		await scrollToMessage(messageId);
	} catch {
		// Keep the room usable even if the deep-linked message is unavailable.
	}
}

function toFetchError(err: unknown): 'notFound' | 'error' {
	const code = (err as { code?: string } | null)?.code;
	return code === 'NO_SUCH_ROOM' || code === 'NO_SUCH_USER' ? 'notFound' : 'error';
}

async function initialize() {
	const LIMIT = 20;

	if (initializing.value) return;

	initializing.value = true;
	initialized.value = false;
	canFetchMore.value = false;
	user.value = null;
	room.value = null;
	pinnedMessage.value = null;
	messages.value = [];
	showIndicator.value = false;
	pendingRead = null;
	connection.value?.dispose();
	connection.value = null;
	window.document.removeEventListener('visibilitychange', onVisibilitychange);
	fetchError.value = null;

	if (props.userId) {
		const result = await Promise.all([
			misskeyApi('users/show', { userId: props.userId }),
			misskeyApi('chat/messages/user-timeline', { userId: props.userId, limit: LIMIT }),
		]).catch(err => {
			fetchError.value = toFetchError(err);
			return null;
		});

		if (result == null) {
			initializing.value = false;
			return;
		}

		const [u, m] = result;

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
		if (r == null) {
			initializing.value = false;
			return;
		}

		if (props.inviteCode && !r.isJoined) {
			const inviteKey = `${r.id}:${props.inviteCode}`;
			if (handledInviteCodeKey.value !== inviteKey) {
				handledInviteCodeKey.value = inviteKey;
				try {
					await os.apiWithDialog('chat/rooms/invite-links/use', {
						code: props.inviteCode,
						roomId: r.id,
					}, undefined, {
						'84af6cb9-e7e1-4855-aefc-c6441c4e9836': {
							title: r.name,
							text: '邀请链接无效、已失效或已被撤销。',
						},
						'85ae18cb-d955-4487-a181-b5d7d0915687': {
							title: r.name,
							text: '群成员已达上限。',
						},
						'6ea4ef33-0e90-44f7-af68-21cece7f69e4': {
							title: r.name,
							text: '你已被该群封禁，无法通过邀请链接加入。',
						},
					});

					initializing.value = false;
					await initialize();
					return;
				} catch {
					// Keep showing the room details so the user can still understand the current state.
				}
			}
		}

		if (r.invitationExists) {
			const confirm = await os.confirm({
				type: 'question',
				title: r.name,
				text: '你已收到这个群聊的邀请。\n是否现在加入？',
			});
			if (confirm.canceled) {
				initializing.value = false;
				router.push('/chat');
				return;
			} else {
				await os.apiWithDialog('chat/rooms/join', { roomId: r.id });
				initializing.value = false;
				initialize();
				return;
			}
		}

		room.value = r;
		if (r.isJoined) {
			const timeline = await misskeyApi('chat/messages/room-timeline', { roomId: r.id, limit: LIMIT }).catch(err => {
				fetchError.value = toFetchError(err);
				return null;
			});
			if (timeline == null) {
				initializing.value = false;
				return;
			}

			messages.value = timeline.map(x => normalizeMessage(x));
			canFetchMore.value = messages.value.length === LIMIT;
			await loadPinnedMessage();

			connection.value = useStream().useChannel('chatRoom', {
				roomId: room.value.id,
			});
			connection.value.on('message', onMessage);
			connection.value.on('deleted', onDeleted);
			connection.value.on('react', onReact);
			connection.value.on('unreact', onUnreact);
		}
	}

	window.document.addEventListener('visibilitychange', onVisibilitychange);

	initialized.value = true;
	initializing.value = false;

	if (props.messageId) {
		await ensureMessageVisible(props.messageId);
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

async function fetchMore() {
	const LIMIT = 30;

	moreFetching.value = true;

	const newMessages = props.userId ? await misskeyApi('chat/messages/user-timeline', {
		userId: user.value!.id,
		limit: LIMIT,
		untilId: messages.value[messages.value.length - 1].id,
	}) : await misskeyApi('chat/messages/room-timeline', {
		roomId: room.value!.id,
		limit: LIMIT,
		untilId: messages.value[messages.value.length - 1].id,
	});

	messages.value.push(...newMessages.map(x => normalizeMessage(x)));

	canFetchMore.value = newMessages.length === LIMIT;
	moreFetching.value = false;
}

async function loadPinnedMessage() {
	if (room.value == null || !room.value.isJoined || room.value.pinnedMessageId == null) {
		pinnedMessage.value = null;
		return;
	}

	try {
		pinnedMessage.value = await misskeyApi('chat/messages/show', {
			messageId: room.value.pinnedMessageId,
		});
	} catch {
		pinnedMessage.value = null;
	}
}

async function refreshRoomState() {
	if (props.roomId == null) return;

	try {
		const updatedRoom = await misskeyApi('chat/rooms/show', {
			roomId: props.roomId,
		});
		room.value = updatedRoom;
		emitChatRoomUpdated(updatedRoom.id, updatedRoom);
		if (!updatedRoom.isJoined) {
			connection.value?.dispose();
			connection.value = null;
		}
	} catch {
		// noop
	}
}

function onMessage(message: Misskey.entities.ChatMessageLite) {
	sound.playMisskeySfx('chatMessage');

	messages.value.unshift(normalizeMessage(message));

	if (room.value != null && message.type === 'system') {
		void refreshRoomState();
	}

	const scroller = getScrollContainer(timelineEl.value);
	if (message.fromUserId !== $i.id) {
		pendingRead = message.id;
		showIndicator.value = true;
	}
	if (scroller && isActivated && tab.value === 'chat' && (message.fromUserId === $i.id || nearLatest(scroller.scrollTop))) {
		void nextTick(onIndicatorClick);
	}
}

function onDeleted(id: string) {
	const index = messages.value.findIndex(m => m.id === id);
	if (index !== -1) {
		messages.value.splice(index, 1);
	}

	if (room.value?.pinnedMessageId === id) {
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

function onIndicatorClick() {
	const scroller = getScrollContainer(timelineEl.value);
	if (!scroller) return;
	scroller.scrollTop = 0;
	catchUp();
}

async function mentionUser(user: Misskey.entities.UserLite) {
	tab.value = 'chat';
	await nextTick();
	formEl.value?.mentionUser(user);
}

function onVisibilitychange() {
	catchUp();
}

onMounted(() => {
	initialize();
});

onActivated(() => {
	if (!initialized.value) {
		initialize();
	} else if (props.roomId) {
		void refreshRoomState();
	}
});

onBeforeUnmount(() => {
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
			title: '邀请成员',
			text: '该用户已经收到过这个群聊的邀请。',
		},
		'09d36d36-2eff-49cf-ad9c-714f2f22f061': {
			title: '邀请成员',
			text: '该用户已经在这个群聊中。',
		},
		'2fe10100-3628-4960-a8ca-2d7f1996758f': {
			title: '邀请成员',
			text: '群成员已达上限。',
		},
		'f24758f4-d12e-47f9-86d2-95a4d1c78029': {
			title: '邀请成员',
			text: '不能邀请自己。',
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
		title: '申请加入群聊',
		text: '申请理由（选填）',
		maxLength: 1024,
	});
	if (canceled) return;

	await os.apiWithDialog('chat/rooms/requests/create', {
		roomId: room.value.id,
		message: result ?? undefined,
	}, undefined, {
		'41333c6f-0e26-46d7-8f2b-c47f714b4d87': {
			title: '申请加入群聊',
			text: '不能向自己创建的群聊提交申请。',
		},
		'b304846f-e151-434c-88a5-f3961473f679': {
			title: '申请加入群聊',
			text: '你已经在这个群聊中。',
		},
		'e4c83205-738b-4ee5-89fc-7c0b7081e609': {
			title: '申请加入群聊',
			text: '你已经收到该群聊邀请，无需重复申请。',
		},
		'7d49d89f-e6d3-4601-a337-5afee4c5501c': {
			title: '申请加入群聊',
			text: '你的入群申请正在处理中。',
		},
	});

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

function handleRoomJoinCta() {
	switch (roomJoinCta.value.action) {
		case 'join':
			void joinRoomDirectly();
			return;
		case 'request':
			void requestToJoinRoom();
			return;
		case 'cancel-request':
			void cancelJoinRequest();
			return;
		case 'none':
		default:
			return;
	}
}

async function joinRoomDirectly() {
	if (room.value == null || room.value.isJoined) return;

	await os.apiWithDialog('chat/rooms/join', {
		roomId: room.value.id,
	});

	room.value = {
		...room.value,
		isJoined: true,
		invitationExists: false,
		joinRequestExists: false,
		memberCount: room.value.memberCount + 1,
	};
	emitChatRoomUpdated(room.value.id, {
		isJoined: true,
		invitationExists: false,
		joinRequestExists: false,
		memberCount: room.value.memberCount,
	});
	emitChatRoomCollectionsInvalidated(room.value.id, ['joiningRooms', 'myInvitations']);
	emitChatHomeInvalidated({
		reason: 'room-joined',
		roomId: room.value.id,
		scopes: ['joiningRooms', 'myInvitations', 'counts'],
	});
	initialize();
}

async function cancelJoinRequest() {
	if (room.value == null || room.value.isJoined || !room.value.joinRequestExists) return;

	await os.apiWithDialog('chat/rooms/requests/cancel', {
		roomId: room.value.id,
	});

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

	const { canceled } = await os.confirm({
		type: 'warning',
		text: '确定要退出这个群聊吗？',
	});
	if (canceled) return;

	await misskeyApi('chat/rooms/leave', {
		roomId: room.value.id,
	});

	emitChatRoomCollectionsInvalidated(room.value.id, ['joiningRooms']);
	emitChatHomeInvalidated({
		reason: 'room-left',
		roomId: room.value.id,
		scopes: ['joiningRooms', 'counts'],
	});
	router.push('/chat');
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

function showMenu(ev: PointerEvent) {
	const menuItems: MenuItem[] = [];

	if (room.value) {
		if (room.value.canInvite) {
			menuItems.push({
				text: '邀请成员',
				icon: 'ti ti-user-plus',
				action: () => {
					inviteUser();
				},
			});
		}

		if (room.value.isJoined && room.value.ownerId !== $i.id) {
			menuItems.push({
				text: '退出群聊',
				icon: 'ti ti-x',
				action: () => {
					leaveRoom();
				},
			});
		}
	}

	os.popupMenu(menuItems, ev.currentTarget ?? ev.target);
}

const tab = ref('chat');

const headerTabs = computed(() => room.value ? [{
	key: 'chat',
	title: '聊天',
	icon: 'ti ti-messages',
}, ...(room.value.isJoined ? [{
	key: 'members',
	title: '成员',
	icon: 'ti ti-users',
}, {
	key: 'search',
	title: '搜索',
	icon: 'ti ti-search',
}] : []), {
	key: 'info',
	title: '设置',
	icon: 'ti ti-info-circle',
}] : [{
	key: 'chat',
	title: '聊天',
	icon: 'ti ti-messages',
}, {
	key: 'search',
	title: '搜索',
	icon: 'ti ti-search',
}]);

watch(headerTabs, () => {
	if (!headerTabs.value.some(headerTab => headerTab.key === tab.value)) {
		tab.value = 'chat';
	}
}, {
	immediate: true,
});

const headerActions = computed<PageHeaderItem[]>(() => [{
	icon: 'ti ti-messages',
	text: i18n.ts._community.messages,
	handler: () => router.push('/my/messages'),
}, ...(room.value?.isJoined ? [{
	icon: 'ti ti-dots',
	handler: showMenu,
}] : [])]);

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
				title: '聊天',
			};
		}
	} else {
		return {
			title: '聊天',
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

.root {
}

.more {
	margin: 0 auto;
}

.footer {
	width: 100%;
	position: relative;
}

.new {
	position: absolute;
	bottom: 100%;
	z-index: 1;
	pointer-events: none;
	width: 100%;
	padding-bottom: 8px;
	text-align: center;
}

.newButton {
	pointer-events: auto;
	display: inline-block;
	margin: 0;
	padding: 0 12px;
	line-height: 32px;
	font-size: 12px;
	border-radius: 16px;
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

.contextCard {
	padding: 18px;
	border-radius: 20px;
	background:
		radial-gradient(circle at top right, color(from var(--MI_THEME-accent) srgb r g b / 0.10), transparent 44%),
		color-mix(in srgb, var(--MI_THEME-panel) 94%, var(--MI_THEME-bg) 6%);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-divider) 72%, transparent);
	box-shadow: 0 10px 26px color(from var(--MI_THEME-shadow) srgb r g b / 0.08);
}

.contextHeader {
	display: flex;
	align-items: center;
	gap: 14px;
}

.contextAvatar {
	width: 56px;
	height: 56px;
}

.contextBody {
	min-width: 0;
	flex: 1;
}

.contextTitle {
	font-size: 1.08rem;
	font-weight: 700;
}

.contextMeta {
	display: flex;
	flex-wrap: wrap;
	gap: 10px;
	margin-top: 4px;
	font-size: 0.9rem;
	color: color-mix(in srgb, var(--MI_THEME-fg) 72%, transparent);
}

.contextBadges {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 10px;
}

.contextBadge {
	padding: 6px 10px;
	border-radius: 999px;
	font-size: 0.78rem;
	line-height: 1;
	background: color-mix(in srgb, var(--MI_THEME-bg) 78%, var(--MI_THEME-panel) 22%);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-divider) 80%, transparent);
}

.contextLink {
	padding: 8px 12px;
	border-radius: 999px;
	font-size: 0.85rem;
	color: var(--MI_THEME-accent);
	background: color(from var(--MI_THEME-accent) srgb r g b / 0.10);
}

.contextRoom {
	display: grid;
	gap: 14px;
}

.contextDescription,
.announcementBody {
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	font-size: 0.95rem;
	line-height: 1.6;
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
	padding: 2px 0;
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
