<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="isSystemMessage" :class="$style.systemRoot">
	<div :class="$style.systemChip">{{ systemEventText }}</div>
	<MkTime :class="$style.systemTime" :time="message.createdAt"/>
</div>

<div v-else :class="[$style.root, { [$style.isMe]: isMe }]">
	<MkAvatar
		:class="[$style.avatar, prefer.s.useStickyIcons ? $style.useSticky : null]"
		:user="message.fromUser!"
		:link="!isMe"
		:preview="false"
		@pointerdown="onAvatarPointerDown"
		@pointerup="clearAvatarLongPress"
		@pointercancel="clearAvatarLongPress"
		@pointerleave="clearAvatarLongPress"
	/>
	<div :class="[$style.body, message.file != null ? $style.fullWidth : null]" @contextmenu.stop="onContextmenu">
		<div :class="$style.header">
			<template v-if="showSenderHeader && message.fromUser != null">
				<MkUserName :class="$style.senderName" :user="message.fromUser"/>
				<MkAcct :class="$style.senderAcct" :user="message.fromUser"/>
				<div v-if="message.fromUser.badgeRoles?.length" :class="$style.badgeRoles">
					<img v-for="(role, i) in message.fromUser.badgeRoles" :key="i" v-tooltip="role.name" :class="$style.badgeRole" :src="role.iconUrl!" alt=""/>
				</div>
			</template>
		</div>
		<MkFukidashi :class="$style.fukidashi" :tail="isMe ? 'right' : 'left'" :fullWidth="message.file != null" :accented="isMe">
			<div v-if="isMentionAll" :class="$style.mentionAll">
				<i class="ti ti-speakerphone"></i>
				<span>@全体成员</span>
			</div>
			<Mfm
				v-if="message.text"
				ref="text"
				class="_selectable"
				:text="message.text"
				:i="$i"
				:nyaize="'respect'"
				:enableEmojiMenu="true"
				:enableEmojiMenuReaction="true"
			/>
			<MkMediaList v-if="message.file" :mediaList="[message.file]" :user="message.fromUser"/>
		</MkFukidashi>
		<MkUrlPreview v-for="url in urls" :key="url" :url="url" style="margin: 8px 0;"/>
		<div :class="$style.footer">
			<button class="_textButton" :aria-label="i18n.ts.more" style="color: currentColor;" @click="showMenu"><i class="ti ti-dots-circle-horizontal"></i></button>
			<MkTime :class="$style.time" :time="message.createdAt"/>
			<MkA v-if="isSearchResult && searchResultTarget != null" :to="searchResultTarget">{{ searchResultLabel }}</MkA>
		</div>
		<TransitionGroup
			:enterActiveClass="prefer.s.animation ? $style.transition_reaction_enterActive : ''"
			:leaveActiveClass="prefer.s.animation ? $style.transition_reaction_leaveActive : ''"
			:enterFromClass="prefer.s.animation ? $style.transition_reaction_enterFrom : ''"
			:leaveToClass="prefer.s.animation ? $style.transition_reaction_leaveTo : ''"
			:moveClass="prefer.s.animation ? $style.transition_reaction_move : ''"
			tag="div" :class="$style.reactions"
		>
			<div v-for="record in message.reactions" :key="record.reaction + record.user.id" :class="[$style.reaction, record.user.id === $i.id ? $style.reactionMy : null]" @click="onReactionClick(record)">
				<MkAvatar :user="record.user" :link="false" :class="$style.reactionAvatar"/>
				<MkReactionIcon
					:withTooltip="true"
					:reaction="record.reaction.replace(/^:(\w+):$/, ':$1@.:')"
					:noStyle="true"
					:class="$style.reactionIcon"
				/>
			</div>
		</TransitionGroup>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, provide } from 'vue';
import * as mfm from 'mfm-js';
import * as Misskey from 'misskey-js';
import { url as baseUrl } from '@@/js/config.js';
import { isLink } from '@@/js/is-link.js';
import type { MenuItem } from '@/types/menu.js';
import type { NormalizedChatMessage } from './room.vue';
import { extractUrlFromMfm } from '@/utility/extract-url-from-mfm.js';
import { formatChatSystemEventText, isSystemChatMessage } from '@/utility/chat-system-event-text.js';
import MkUrlPreview from '@/components/MkUrlPreview.vue';
import { i18n } from '@/i18n.js';
import { ensureSignin } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkFukidashi from '@/components/MkFukidashi.vue';
import * as os from '@/os.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import MkMediaList from '@/components/MkMediaList.vue';
import { reactionPicker } from '@/utility/reaction-picker.js';
import * as sound from '@/utility/sound.js';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import { prefer } from '@/preferences.js';
import { DI } from '@/di.js';
import { getHTMLElementOrNull } from '@/utility/get-dom-node-or-null.js';
import MkAcct from '@/components/global/MkAcct.vue';

const $i = ensureSignin();

const props = defineProps<{
	message: NormalizedChatMessage | Misskey.entities.ChatMessage;
	isSearchResult?: boolean;
	allowPin?: boolean;
	isPinned?: boolean;
}>();

const emit = defineEmits<{
	(ev: 'togglePin', messageId: string | null): void;
	(ev: 'mentionUser', user: Misskey.entities.UserLite): void;
}>();

const isSystemMessage = computed(() => isSystemChatMessage(props.message));
const systemEventText = computed(() => formatChatSystemEventText(props.message));
const isMe = computed(() => props.message.fromUserId === $i.id);
const isMentionAll = computed(() => (props.message as { mentionAll?: boolean }).mentionAll === true);
const isRoomMessage = computed(() => {
	return 'toRoomId' in props.message && props.message.toRoomId != null;
});
const showSenderHeader = computed(() => {
	if (isSystemMessage.value) return false;
	if (props.message.fromUser == null) return false;
	if (isRoomMessage.value) return true;
	return !isMe.value && prefer.s['chat.showSenderName'];
});
const urls = computed(() => props.message.text && !isSystemMessage.value ? extractUrlFromMfm(mfm.parse(props.message.text)) : []);
const searchResultTarget = computed(() => {
	if (!props.isSearchResult) return null;

	if ('toRoomId' in props.message && props.message.toRoomId != null) {
		return `/chat/room/${props.message.toRoomId}?messageId=${encodeURIComponent(props.message.id)}`;
	}

	if (!('toUserId' in props.message) || props.message.toUserId == null) return null;

	const otherUserId = props.message.fromUserId === $i.id ? props.message.toUserId : props.message.fromUserId;
	return `/chat/user/${otherUserId}?messageId=${encodeURIComponent(props.message.id)}`;
});
const searchResultLabel = computed(() => {
	if ('toRoom' in props.message && props.message.toRoom != null) {
		return props.message.toRoom.name;
	}

	if ('toUser' in props.message && props.message.toUser != null && props.message.fromUserId === $i.id) {
		return `@${props.message.toUser.username}`;
	}

	if (props.message.fromUser != null) {
		return `@${props.message.fromUser.username}`;
	}

	return '查看原聊天';
});

let avatarLongPressTimer = 0;

provide(DI.mfmEmojiReactCallback, (reaction) => {
	if ($i.policies.chatAvailability !== 'available' || isSystemMessage.value) return;

	sound.playMisskeySfx('reaction');
	misskeyApi('chat/messages/react', {
		messageId: props.message.id,
		reaction: reaction,
	});
});

function react(ev: PointerEvent) {
	if ($i.policies.chatAvailability !== 'available' || isSystemMessage.value) return;

	const targetEl = getHTMLElementOrNull(ev.currentTarget ?? ev.target);
	if (!targetEl) return;

	reactionPicker.show(targetEl, null, async (reaction) => {
		sound.playMisskeySfx('reaction');
		misskeyApi('chat/messages/react', {
			messageId: props.message.id,
			reaction: reaction,
		});
	});
}

function onReactionClick(record: Misskey.entities.ChatMessage['reactions'][0]) {
	if ($i.policies.chatAvailability !== 'available' || isSystemMessage.value) return;

	if (record.user.id === $i.id) {
		misskeyApi('chat/messages/unreact', {
			messageId: props.message.id,
			reaction: record.reaction,
		});
	} else {
		if (!props.message.reactions.some(r => r.user.id === $i.id && r.reaction === record.reaction)) {
			sound.playMisskeySfx('reaction');
			misskeyApi('chat/messages/react', {
				messageId: props.message.id,
				reaction: record.reaction,
			});
		}
	}
}

function onContextmenu(ev: PointerEvent) {
	if (isSystemMessage.value) return;
	if (ev.target && isLink(ev.target as HTMLElement)) return;
	if (window.getSelection()?.toString() !== '') return;

	showMenu(ev, true);
}

function mentionSender() {
	if (!isRoomMessage.value || isMe.value || props.message.fromUser == null) return;
	emit('mentionUser', props.message.fromUser);
}

function onAvatarPointerDown(ev: PointerEvent) {
	if (!isRoomMessage.value || isMe.value || props.message.fromUser == null || $i.policies.chatAvailability !== 'available') return;

	window.clearTimeout(avatarLongPressTimer);
	avatarLongPressTimer = window.setTimeout(() => {
		ev.preventDefault();
		mentionSender();
	}, 550);
}

function clearAvatarLongPress() {
	window.clearTimeout(avatarLongPressTimer);
	avatarLongPressTimer = 0;
}

function showMenu(ev: PointerEvent, contextmenu = false) {
	if (isSystemMessage.value) return;

	const menu: MenuItem[] = [];

	if (!isMe.value && $i.policies.chatAvailability === 'available') {
		if (isRoomMessage.value && props.message.fromUser != null) {
			menu.push({
				text: '@TA',
				icon: 'ti ti-at',
				action: () => {
					mentionSender();
				},
			});
		}

		menu.push({
			text: '回应',
			icon: 'ti ti-mood-plus',
			action: (event) => {
				react(event);
			},
		});

		menu.push({
			type: 'divider',
		});
	}

	menu.push({
		text: '复制内容',
		icon: 'ti ti-copy',
		action: () => {
			copyToClipboard(props.message.text ?? '');
		},
	});

	menu.push({
		type: 'divider',
	});

	if (props.allowPin && isRoomMessage.value) {
		menu.push({
			text: props.isPinned ? '取消置顶' : '置顶消息',
			icon: props.isPinned ? 'ti ti-pin-off' : 'ti ti-pin',
			action: () => {
				emit('togglePin', props.isPinned ? null : props.message.id);
			},
		});

		menu.push({
			type: 'divider',
		});
	}

	if (isMe.value && $i.policies.chatAvailability === 'available') {
		menu.push({
			text: i18n.ts.delete,
			icon: 'ti ti-trash',
			danger: true,
			action: async () => {
				const confirmation = await os.confirm({ type: 'warning', text: i18n.ts._community.deleteChatForEveryone });
				if (confirmation.canceled) return;
				await misskeyApi('chat/messages/delete', {
					messageId: props.message.id,
				});
			},
		});
	}

	if (!isMe.value && props.message.fromUser != null) {
		menu.push({
			text: '举报',
			icon: 'ti ti-exclamation-circle',
			action: async () => {
				const localUrl = `${baseUrl}/chat/messages/${props.message.id}`;
				const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkAbuseReportWindow.vue').then(x => x.default), {
					user: props.message.fromUser!,
					initialComment: `${localUrl}\n-----\n`,
				}, {
					closed: () => dispose(),
				});
			},
		});
	}

	if (contextmenu) {
		os.contextMenu(menu, ev);
	} else {
		os.popupMenu(menu, ev.currentTarget ?? ev.target);
	}
}
</script>

<style lang="scss" module>
.transition_reaction_move,
.transition_reaction_enterActive,
.transition_reaction_leaveActive {
	transition: opacity 0.2s cubic-bezier(0,.5,.5,1), transform 0.2s cubic-bezier(0,.5,.5,1) !important;
}
.transition_reaction_enterFrom,
.transition_reaction_leaveTo {
	opacity: 0;
	transform: scale(0.7);
}
.transition_reaction_leaveActive {
	position: absolute;
}

.systemRoot {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 6px;
	padding: 4px 0;
}

.systemChip {
	max-width: min(100%, 560px);
	padding: 10px 14px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 78%, var(--MI_THEME-accent) 22%);
	color: var(--MI_THEME-fg);
	font-size: 0.9em;
	line-height: 1.5;
	text-align: center;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.systemTime {
	font-size: 0.75em;
	opacity: 0.6;
}

.root {
	position: relative;
	display: flex;

	&.isMe {
		flex-direction: row-reverse;
		text-align: right;

		.footer {
			flex-direction: row-reverse;
		}
	}
}

.avatar {
	display: block;
	width: 50px;
	height: 50px;

	&.useSticky {
		position: sticky;
		top: calc(16px + var(--MI-stickyTop, 0px));
	}
}

@container (max-width: 450px) {
	.avatar {
		width: 36px;
		height: 36px;
		flex: none;
	}

	.fukidashi {
		font-size: 15px;
		line-height: 1.55;
	}
}

.body {
	margin: 0 9px;
	min-width: 0;

	&.fullWidth {
		width: 100%;
	}
}

.header {
	min-height: 4px;
	font-size: 80%;
	display: flex;
	align-items: center;
	gap: 0.5em;
}

.senderName {
	font-weight: 700;
}

.senderAcct {
	opacity: 0.8;
}

.badgeRoles {
	display: flex;
	align-items: center;
	gap: 0.2em;
}

.badgeRole {
	height: 1.2em;
	vertical-align: -20%;
}

.fukidashi {
	text-align: left;
}

.content {
	overflow: clip;
	overflow-wrap: break-word;
	word-break: break-word;
}

.footer {
	display: flex;
	flex-direction: row;
	gap: 0.5em;
	margin-top: 5px;
	align-items: center;
	font-size: 12px;
}

.mentionAll {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin: 0 0 6px;
	padding: 3px 7px;
	border-radius: 999px;
	font-size: 0.85em;
	font-weight: 700;
	color: var(--MI_THEME-mentionMe);
	background: color(from var(--MI_THEME-mentionMe) srgb r g b / 0.12);
}

.time {
	opacity: 0.5;
}

.reactions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	margin-top: 8px;

	&:empty {
		display: none;
	}
}

.reaction {
	display: flex;
	align-items: center;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 999px;
	padding: 8px;

	&.reactionMy {
		border-color: var(--MI_THEME-accent);
	}
}

.reactionAvatar {
	width: 24px;
	height: 24px;
	margin-right: 8px;
}

.reactionIcon {
	width: 24px;
	height: 24px;
}
</style>
