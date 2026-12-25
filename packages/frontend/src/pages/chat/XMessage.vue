<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<strong v-if="standalone && !hidden">{{ searchResultLabel }}</strong>
<div v-if="isSystemMessage" :class="$style.systemRoot">
	<div :class="$style.systemChip">{{ systemEventText }}</div>
	<MkTime :class="$style.systemTime" :time="message.createdAt"/>
</div>

<MkContentHidden v-else-if="hidden" :rule="hidden" @reveal="reveal"/>
<div v-else :class="[$style.root, { [$style.isMe]: isMe && !standalone, [$style.result]: isSearchResult, [$style.standalone]: standalone }]">
	<MkAvatar
		:class="[$style.avatar, canMention ? $style.mentionable : null, prefer.s.useStickyIcons ? $style.useSticky : null]"
		:user="message.fromUser!"
		:link="!isMe"
		:preview="false"
		@pointerdown="onAvatarPointerDown"
		@pointermove="onAvatarMove"
		@click.capture="onAvatarClick"
		@contextmenu.capture="onAvatarContextMenu"
		@pointerup="clearAvatarLongPress"
		@pointercancel="clearAvatarLongPress"
		@pointerleave="clearAvatarLongPress"
	/>
	<div :class="[$style.body, message.file != null ? $style.fullWidth : null]" @contextmenu.stop="onContextmenu">
		<div v-if="showSenderHeader" :class="$style.header">
			<template v-if="message.fromUser != null">
				<MkUserName :class="$style.senderName" :user="message.fromUser"/>
				<span v-if="ownerId === message.fromUserId" :class="$style.owner">{{ i18n.ts._messageCenter.groupOwner }}</span>
				<MkAcct v-if="isSearchResult || message.fromUser.host" :class="$style.senderAcct" :user="message.fromUser"/>
			</template>
		</div>
		<div v-if="message.text || isMentionAll || message.replyId" :class="$style.bubble">
			<div v-if="message.replyId" :class="$style.quote">
				<button v-if="chain.length > 1" class="_button" :class="$style.expand" :aria-expanded="expanded" :aria-label="expanded ? i18n.ts._community.collapseReplies : i18n.ts._messageCenter.replyChain" :title="expanded ? i18n.ts._community.collapseReplies : i18n.ts._messageCenter.replyChain" @click="expanded = !expanded">
					<i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
				</button>
				<button v-for="source in expanded ? chain : chain.slice(-1)" :key="source.id" class="_button" :class="$style.source" :disabled="!canLocate" :title="i18n.ts._communityContent.chatShowOriginal" @click="emit('locate', source.id)">
					<bdi class="_nowrap">{{ source.author }}</bdi>
					<span>{{ source.text || (sources?.get(source.id)?.file?.type.startsWith('image/') ? i18n.ts.image : i18n.ts.file) }}</span>
				</button>
				<span v-if="!chain.length">{{ i18n.ts._communityContent.chatReplyUnavailable }}</span>
			</div>
			<div v-if="isMentionAll" :class="$style.mentionAll">
				<i class="ti ti-speakerphone"></i>
				<span>@{{ i18n.ts._groupChat.everyone }}</span>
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
		</div>
		<MkMediaList v-if="message.file" :class="$style.media" :mediaList="[message.file]" :user="message.fromUser"/>
		<MkUrlPreview v-for="url in urls" :key="url" :url="url" style="margin: 8px 0;"/>
		<div :class="$style.footer">
			<time v-if="!isSearchResult" :datetime="message.createdAt" :title="new Date(message.createdAt).toLocaleString()">{{ time }}</time>
			<button v-if="canReply && !isSearchResult" class="_button" :aria-label="i18n.ts.reply" :title="i18n.ts.reply" @pointerdown.prevent @click="emit('reply')"><i class="ti ti-arrow-back-up" aria-hidden="true"></i></button>
			<button class="_button" :aria-label="i18n.ts.more" :title="new Date(message.createdAt).toLocaleString()" @click="showMenu"><i class="ti ti-dots"></i></button>
			<MkTime v-if="isSearchResult" :class="$style.time" :time="message.createdAt"/>
			<button v-if="isSearchResult && canLocate" class="_button _link" @click="emit('locate', message.id)">{{ i18n.ts._roomDaily.showContext }}</button>
			<MkA v-else-if="isSearchResult && !standalone && searchResultTarget != null" :to="searchResultTarget">{{ searchResultLabel }}</MkA>
		</div>
		<TransitionGroup
			:enterActiveClass="prefer.s.animation ? $style.transition_reaction_enterActive : ''"
			:leaveActiveClass="prefer.s.animation ? $style.transition_reaction_leaveActive : ''"
			:enterFromClass="prefer.s.animation ? $style.transition_reaction_enterFrom : ''"
			:leaveToClass="prefer.s.animation ? $style.transition_reaction_leaveTo : ''"
			:moveClass="prefer.s.animation ? $style.transition_reaction_move : ''"
			tag="div" :class="$style.reactions"
		>
			<button v-for="record in message.reactions" :key="record.reaction + record.user.id" class="_button" :aria-pressed="record.user.id === $i.id" :disabled="$i.policies.chatAvailability !== 'available'" :class="[$style.reaction, record.user.id === $i.id ? $style.reactionMy : null]" @click="onReactionClick(record)">
				<MkAvatar :user="record.user" :link="false" :class="$style.reactionAvatar"/>
				<MkReactionIcon
					:withTooltip="true"
					:reaction="record.reaction.replace(/^:(\w+):$/, ':$1@.:')"
					:noStyle="true"
					:class="$style.reactionIcon"
				/>
			</button>
		</TransitionGroup>
	</div>
</div>
<MkButton v-if="standalone && searchResultTarget" type="routerLink" :to="searchResultTarget" primary rounded :class="tools.primary">{{ i18n.ts._toolbox.openChat }}</MkButton>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onDeactivated, provide, ref } from 'vue';
import * as mfm from 'mfm-js';
import * as Misskey from 'misskey-js';
import { isLink } from '@@/js/is-link.js';
import type { MenuItem } from '@/types/menu.js';
import type { NormalizedChatMessage } from './room.vue';
import { extractUrlFromMfm } from '@/utility/extract-url-from-mfm.js';
import { formatChatSystemEventText, isSystemChatMessage } from '@/utility/chat-system-event-text.js';
import MkUrlPreview from '@/components/MkUrlPreview.vue';
import MkContentHidden from '@/components/MkContentHidden.vue';
import { chatReplyChain } from './state.js';
import { hideList, useTemporaryHide } from '@/utility/temporary-hide.js';
import { i18n } from '@/i18n.js';
import { ensureSignin } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import MkMediaList from '@/components/MkMediaList.vue';
import { reactionPicker } from '@/utility/reaction-picker.js';
import * as sound from '@/utility/sound.js';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import { prefer } from '@/preferences.js';
import { DI } from '@/di.js';
import { getHTMLElementOrNull } from '@/utility/get-dom-node-or-null.js';
import tools from '../tools.module.scss';
import MkButton from '@/components/MkButton.vue';
import MkAcct from '@/components/global/MkAcct.vue';

const $i = ensureSignin();

const props = defineProps<{
	message: NormalizedChatMessage | Misskey.entities.ChatMessage;
	isSearchResult?: boolean;
	standalone?: boolean;
	ownerId?: string;
	canReply?: boolean;
	canLocate?: boolean;
	sources?: ReadonlyMap<string, NormalizedChatMessage>;
	allowPin?: boolean;
	isPinned?: boolean;
}>();

const emit = defineEmits<{
	(ev: 'reply'): void;
	(ev: 'deleted', id: string): void;
	(ev: 'locate', messageId: string): void;
	(ev: 'togglePin', messageId: string | null): void;
	(ev: 'mentionUser', user: Misskey.entities.UserLite): void;
}>();

const isSystemMessage = computed(() => isSystemChatMessage(props.message));
const systemEventText = computed(() => formatChatSystemEventText(props.message));
const expanded = ref(false);
const rules = hideList();
const chain = computed(() => chatReplyChain(props.message, props.sources ?? new Map(),
	new Set(rules?.rules.value.filter(rule => rule.kind === 'message').map(rule => rule.value))));
const time = computed(() => new Date(props.message.createdAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
const { hidden, reveal } = useTemporaryHide(() => props.message.id);
const isMe = computed(() => props.message.fromUserId === $i.id);
const isMentionAll = computed(() => (props.message as { mentionAll?: boolean }).mentionAll === true);
const isRoomMessage = computed(() => {
	return 'toRoomId' in props.message && props.message.toRoomId != null;
});
const showSenderHeader = computed(() => {
	if (isSystemMessage.value) return false;
	if (props.message.fromUser == null) return false;
	if (props.standalone) return true;
	if (isRoomMessage.value) return !isMe.value || props.isSearchResult;
	return !isMe.value && prefer.s['chat.showSenderName'];
});
const urls = computed(() => props.message.text && !isSystemMessage.value ? extractUrlFromMfm(mfm.parse(props.message.text)) : []);
const searchResultTarget = computed(() => {
	if (!props.isSearchResult) return null;

	if ('toRoomId' in props.message && props.message.toRoomId != null) {
		return `/chat/room/${props.message.toRoomId}?messageId=${encodeURIComponent(props.message.id)}`;
	}

	if (!('toUserId' in props.message) || props.message.toUserId == null) return null;

	if (props.message.fromUserId !== $i.id && props.message.toUserId !== $i.id) return null;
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

	return i18n.ts._toolbox.openChat;
});

const canMention = computed(() => !props.standalone && isRoomMessage.value && !isMe.value && props.message.fromUser != null && $i.policies.chatAvailability === 'available');
let avatarLongPressTimer = 0;
let avatarOrigin: { x: number; y: number } | null = null;
let mentionedByHold = false;
onBeforeUnmount(clearAvatarLongPress);
onDeactivated(clearAvatarLongPress);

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
	clearAvatarLongPress();
	mentionedByHold = false;
	if (!ev.isPrimary || ev.button !== 0 || !canMention.value) return;
	avatarOrigin = { x: ev.clientX, y: ev.clientY };
	avatarLongPressTimer = window.setTimeout(() => {
		mentionedByHold = true;
		mentionSender();
	}, 550);
}

function onAvatarMove(ev: PointerEvent) {
	if (avatarOrigin && Math.hypot(ev.clientX - avatarOrigin.x, ev.clientY - avatarOrigin.y) > 8) clearAvatarLongPress();
}

function onAvatarContextMenu(ev: PointerEvent) {
	if (ev.pointerType === 'mouse' || (!avatarOrigin && !mentionedByHold)) return;
	ev.preventDefault();
	ev.stopPropagation();
}

function onAvatarClick(ev: MouseEvent) {
	if (!mentionedByHold || ev.detail === 0) return;
	mentionedByHold = false;
	ev.preventDefault();
	ev.stopPropagation();
}

function clearAvatarLongPress() {
	avatarOrigin = null;
	window.clearTimeout(avatarLongPressTimer);
	avatarLongPressTimer = 0;
}

function showMenu(ev: PointerEvent, contextmenu = false) {
	if (isSystemMessage.value) return;

	const menu: MenuItem[] = [{
		type: 'label',
		text: new Date(props.message.createdAt).toLocaleString(),
	}];

	if (props.canReply) {
		menu.push({
			text: i18n.ts.reply,
			icon: 'ti ti-corner-up-left',
			action: () => emit('reply'),
		});
	}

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
			text: i18n.ts._groupChat.react,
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
		text: i18n.ts._groupChat.copyText,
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
			text: props.isPinned ? i18n.ts._communityContent.chatUnpinGroup : i18n.ts._communityContent.chatPinGroup,
			icon: props.isPinned ? 'ti ti-pinned-off' : 'ti ti-pin',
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
				const confirmation = await os.confirm({ type: 'warning', danger: true, okText: i18n.ts.delete, text: i18n.ts._community.deleteChatForEveryone });
				if (confirmation.canceled) return;
				const messageId = props.message.id;
				try {
					await misskeyApi('chat/messages/delete', { messageId });
					emit('deleted', messageId);
				} catch {
					os.toast(i18n.ts._communityContent.failed);
				}
			},
		});
	}

	if (!isMe.value && props.message.fromUser != null) {
		menu.push({
			text: i18n.ts.reportAbuse,
			icon: 'ti ti-exclamation-circle',
			action: async () => {
				const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkAbuseReportWindow.vue').then(x => x.default), {
					user: props.message.fromUser!,
					evidence: { kind: 'chat', id: props.message.id },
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
	flex: none;
	width: 36px;
	height: 36px;
	&.mentionable { -webkit-touch-callout: none; }
	&.useSticky { position: sticky; top: calc(16px + var(--MI-stickyTop, 0px)); }
}

.quote {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	margin-bottom: 6px;
	padding-inline-start: 9px;
	border-inline-start: 2px solid var(--MI_THEME-accent);
	font-size: .86rem;
	line-height: 1.45;
	overflow-wrap: anywhere;
	&:last-child { margin-bottom: 0; }
}

.source, .expand {
	display: block;
	width: 100%;
	text-align: start;
	&:enabled:hover { color: var(--MI_THEME-accent); }
}

.expand, .source bdi {
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

.expand {
	grid-column: 2;
	grid-row: 1;
	display: grid;
	place-items: center;
	width: 36px;
	height: 36px;
	border-radius: 50%;
	font-size: 16px;
	&:hover { background: var(--MI_THEME-accentedBg); }

}
.source {
	grid-column: 1;
	min-width: 0;
	padding-block: 3px;
	+ .source { border-top: 1px solid var(--MI_THEME-divider); }
	bdi { display: block; }
	span {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		opacity: .8;
	}
}

.body {
	position: relative;
	margin-inline: 10px;
	min-width: 0;
	max-width: min(82%, calc(100% - 60px));
	&.fullWidth { width: min(100%, 240px); }
}

.header {
	font-size: 12px;
	display: flex;
	align-items: center;
	gap: 6px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	margin-bottom: 6px;
}

.senderName, .senderAcct {
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.owner {
	flex: none;
	font-size: 11px;
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	padding: 1px 5px;
	border-radius: 5px;
}

.bubble {
	width: fit-content;
	max-width: 100%;
	box-sizing: border-box;
	padding: 10px 15px;
	border-radius: 4px 18px 18px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	text-align: start;
	font-size: 1rem;
	line-height: 1.55;
	overflow-wrap: anywhere;
	box-shadow: 0 2px 6px color-mix(in srgb, var(--MI_THEME-fg) 3%, transparent);
	.isMe & {
		background: color-mix(in srgb, var(--MI_THEME-brand, var(--MI_THEME-accent)) 18%, var(--MI_THEME-panel));
		border-radius: 18px 4px 18px 18px;
		margin-inline-start: auto;
	}
}

.media {
	border-radius: 10px;
	overflow: clip;
	width: 100%;
	.bubble + & { margin-top: 6px; }
}

.footer {
	display: flex;
	gap: 6px;
	align-items: center;
	font-size: 12px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	button { width: 36px; height: 36px; font-size: 14px; border-radius: 50%; }
	button:hover { background: var(--MI_THEME-buttonHoverBg); }
}

.root.result .footer {
	flex-wrap: wrap;
	button { min-height: 44px; min-width: 44px; }
	button:last-child { width: auto; border-radius: 12px; padding-inline: 6px; }
}

.root.standalone {
	display: grid;
	grid-template-columns: 44px minmax(0, 1fr);
	column-gap: 12px;
	row-gap: 14px;

	.avatar { width: 44px; height: 44px; position: relative; top: auto; }
	.body { display: contents; }
	.body > * { grid-column: 1 / -1; min-width: 0; }
	.body > .header {
		grid-column: 2;
		font-size: .9rem;
		margin: 0;
		flex-wrap: wrap;
	}
	.senderName { font-weight: 600; color: var(--MI_THEME-fg); }
	.bubble {
		width: 100%;
		padding: 14px 0 0;
		background: transparent;
		border-radius: 0;
		border-top: 1px solid var(--MI_THEME-divider);
	}
	.media { max-width: min(100%, 420px); }
	.footer button { width: 44px; height: 44px; }
}

.root:not(.result) .footer {
	gap: 0;
	time { margin-inline: 6px; font-variant-numeric: tabular-nums; }
	button { height: 32px; width: 36px; font-size: 16px; }
	@media (pointer: coarse) {
		button { height: 40px; width: 44px; }
	}
}

@container (max-width: 580px) {
	.bubble { padding: 9px 13px; }
	.body.fullWidth { width: min(100%, 240px); }
	.media { max-width: 100%; .isMe & { margin-inline-start: auto; } }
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
