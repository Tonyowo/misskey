<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	v-if="!sessionChanged"
	:class="$style.root"
	@dragover.stop="onDragover"
	@drop.stop="onDrop"
>
	<div v-if="replyId" :class="$style.reply" role="status">
		<i class="ti ti-corner-up-left" aria-hidden="true"></i>
		<span class="_nowrap">{{ i18n.ts.reply }} {{ replyHidden ? i18n.ts._communityContent.chatReplyUnavailable : replyLabel }}</span>
		<button class="_button" :aria-label="i18n.ts.cancel + i18n.ts.reply" @pointerdown.prevent @click="cancelReply"><i class="ti ti-x" aria-hidden="true"></i></button>
	</div>
	<div v-if="draftFailed" role="alert">{{ i18n.ts._communityContent.failed }}</div>
	<div v-if="pending" :class="$style.pending" role="status">
		<span class="_nowrap"><i v-if="pending.replyId" class="ti ti-corner-up-left" :aria-label="i18n.ts.reply"></i> {{ pending.text || pending.file?.name }}</span>
		<template v-if="!sending">
			<button v-if="pending.text" class="_textButton" @click="copyPending">{{ i18n.ts.copyContent }}</button>
			<button v-if="!cannotRetry" class="_textButton" :disabled="offline || isSpeakMuted || composing" @click="send(true)">{{ i18n.ts.retry }}</button>
			<button class="_textButton" @click="dismissPending">{{ i18n.ts._communityContent.stopRetry }}</button>
		</template>
	</div>
	<div v-if="offline && !isSpeakMuted" :class="$style.offline" role="status">
		<i class="ti ti-wifi-off" aria-hidden="true"></i>
		{{ draftFailed || (!text && !file && !pending) ? i18n.ts._communityRecovery.offline : i18n.ts._communityContent.chatOffline }}
	</div>
	<div v-else-if="sendError && !(isSpeakMuted && sendError === i18n.ts._communityContent.chatMuted)" :class="$style.sendError" role="alert">{{ sendError }}</div>
	<button v-if="file" class="_button" :class="$style.file" :aria-label="i18n.ts.remove + ' ' + file.name" @click="file = null">
		<img v-if="thumbnail" :src="thumbnail" alt="">
		<i v-else class="ti ti-paperclip" aria-hidden="true"></i>
		<span class="_nowrap">{{ file.name }}</span><i class="ti ti-x" aria-hidden="true"></i>
	</button>
	<div :class="$style.bar" @compositionstart="composing = true" @compositionend="finishComposition">
		<button class="_button" :disabled="isSpeakMuted" :aria-label="i18n.ts.selectFile" :class="$style.button" @click="chooseFile"><i class="ti ti-photo" aria-hidden="true"></i></button>
		<MkPostFormTextEditor
			ref="textEditorEl"
			v-model="text"
			:class="$style.editor"
			:aria-label="textareaPlaceholder"
			:placeholder="textareaPlaceholder"
			:readonly="isSpeakMuted"
			@focusin="emojiOpen = false"
			@keydown="onKeydown"
			@paste="onPaste"
		/>
		<button class="_button" :class="$style.button" data-emoji-toggle :aria-expanded="emojiOpen" :aria-label="emojiOpen ? i18n.ts.text : i18n.ts.emoji" :disabled="emojiDisabled" @pointerdown.prevent="preserveTextSelection" @click="toggleEmoji"><i :class="emojiOpen ? 'ti ti-keyboard' : 'ti ti-mood-smile'" aria-hidden="true"></i></button>
		<button class="_button" :class="[$style.button, $style.send]" :disabled="offline || !canSend || sending || composing" :aria-label="sendButtonTitle" :title="sendButtonTitle" @pointerdown.prevent @click="send()">
			<i v-if="!sending" class="ti ti-send" aria-hidden="true"></i><MkLoading v-else :em="true"/>
		</button>
	</div>
	<ComposerEmojiPicker v-if="emojiOpen && !emojiDisabled" embedded :class="$style.emojiPanel" :pinnedEmojis="pinnedEmojis" @chosen="chooseEmoji" @esc="dismissEmoji"/>
	<input ref="fileEl" style="display: none;" type="file" @change="onChangeFile"/>
</div>
</template>

<script lang="ts" setup>
import { onMounted, watch, ref, shallowRef, computed, nextTick, onBeforeUnmount, useTemplateRef } from 'vue';
import * as Misskey from 'misskey-js';
import { useTemporaryHide } from '@/utility/temporary-hide.js';
import { canRestoreRejectedMessage, messageDraft, newPendingMessage } from './message-draft.js';
import { ensureSignin } from '@/i.js';
import { caretScrollDelta } from './mobile-layout.js';
import { i18n } from '@/i18n.js';
import { toASCII } from 'punycode.js';
import { formatTimeString } from '@/utility/format-time-string.js';
import { selectFile } from '@/utility/drive.js';
import * as os from '@/os.js';
import { useComposerOffline } from '@/composables/use-composer-offline.js';
import { matchesSession } from '@/utility/account-session.js';
import { miLocalStorage } from '@/local-storage.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { prefer } from '@/preferences.js';
import { Autocomplete } from '@/utility/autocomplete.js';
import { ComposerEmojiPicker, useComposerEmoji } from '@/composables/use-composer-emoji.js';
import { checkDragDataType, getDragData } from '@/drag-and-drop.js';
import MkPostFormTextEditor from '@/components/MkPostFormTextEditor.vue';

const emit = defineEmits<{
	(ev: 'permissionChanged'): void;
	(ev: 'confirmed', message: Misskey.entities.ChatMessageLite): void;
}>();

const props = defineProps<{
	user?: Misskey.entities.UserDetailed | null;
	room?: Misskey.entities.ChatRoom | null;
}>();

const textEditorEl = useTemplateRef<InstanceType<typeof MkPostFormTextEditor>>('textEditorEl');
const fileEl = shallowRef<HTMLInputElement>();

const owner = ensureSignin();
const ownerId = owner.id;
const draft = messageDraft(ownerId, props.user ? { type: 'user', id: props.user.id } : { type: 'room', id: props.room!.id });
const initial = draft.read();
const replyId = ref(initial?.replyId);
const replyLabel = ref('');
const replyUnavailable = ref(false);
const { hidden: replyHidden } = useTemporaryHide(() => replyId.value ?? null);

function cancelReply() {
	replyUnavailable.value = false;
	replyId.value = undefined;
	replyLabel.value = '';
}

function replyTo(message: Pick<Misskey.entities.ChatMessage, 'id' | 'text' | 'fromUser' | 'file'>) {
	if (isSpeakMuted.value || !message.fromUser) return;
	replyUnavailable.value = false;
	replyId.value = message.id;
	replyLabel.value = (message.fromUser.name || message.fromUser.username) + ' · ' + (message.text || (message.file?.type.startsWith('image/') ? i18n.ts.image : i18n.ts.file));
	textEditorEl.value?.focus();
}

let replyVersion = 0;

function replyDeleted(id: string) {
	if (replyId.value !== id) return;
	replyVersion++;
	replyUnavailable.value = true;
	replyLabel.value = i18n.ts._communityContent.chatReplyUnavailable;
}

function refreshReply() {
	if (!replyId.value) return;
	const messageId = replyId.value;
	const version = ++replyVersion;
	if (!replyLabel.value) replyLabel.value = i18n.ts.loading;
	misskeyApi('chat/messages/show', { messageId }).then(message => {
		if (version !== replyVersion || replyId.value !== messageId || unmounted) return;
		const sameChat = props.room ? message.toRoomId === props.room.id : !message.toRoomId && (
			(message.fromUserId === ownerId && message.toUserId === props.user?.id) ||
			(message.toUserId === ownerId && message.fromUserId === props.user?.id));
		if (sameChat && message.fromUser) {
			replyLabel.value = (message.fromUser.name || message.fromUser.username) + ' · ' + (message.text || (message.file?.type.startsWith('image/') ? i18n.ts.image : i18n.ts.file));
		} else {
			replyDeleted(messageId);
		}
	}).catch(err => {
		if (version !== replyVersion || replyId.value !== messageId || unmounted) return;
		if (err?.code === 'NO_SUCH_MESSAGE') replyDeleted(messageId);
		else if (replyLabel.value === i18n.ts.loading) replyLabel.value = i18n.ts._communityContent.failed;
	});
}

refreshReply();
const text = ref(initial?.text ?? '');
type Attachment = Pick<Misskey.entities.DriveFile, 'id' | 'name'> & Partial<Pick<Misskey.entities.DriveFile, 'type' | 'thumbnailUrl' | 'isSensitive'>>;
const file = ref<Attachment | null>(initial?.file ?? null);
const thumbnail = computed(() => file.value?.type?.startsWith('image/') && file.value.isSensitive === false ? file.value.thumbnailUrl : null);
if (initial?.file) {
	const restored = file.value;
	misskeyApi('drive/files/show', { fileId: initial.file.id }).then(info => {
		if (!unmounted && file.value === restored) file.value = info;
	}).catch(() => { /* Keep the saved filename if the preview is unavailable. */ });
}
const draftFailed = ref(false);
const sessionChanged = ref(false);
const pending = ref(initial?.pending ?? null);
const cannotRetry = ref(false);
const sendError = ref(pending.value ? i18n.ts._communityContent.chatFailed : '');
let unmounted = false;
const sending = ref(false);
const composing = ref(false);
let justComposed = false;
let compositionTimer = 0;
let caretFrame = 0;

function finishComposition() {
	composing.value = false;
	justComposed = true;
	window.clearTimeout(compositionTimer);
	compositionTimer = window.setTimeout(() => { justComposed = false; }, 0);
	revealCaret();
}

function revealCaret() {
	window.cancelAnimationFrame(caretFrame);
	caretFrame = window.requestAnimationFrame(() => {
		const editor = textEditorEl.value?.getRootEl();
		const selection = window.getSelection();
		if (!editor || editor !== window.document.activeElement || !selection?.rangeCount || !selection.isCollapsed || !editor.contains(selection.anchorNode)) return;
		const caret = selection.getRangeAt(0).getBoundingClientRect();
		if (editor.scrollHeight > editor.clientHeight && getTextSelectionRange().end === text.value.length) {
			editor.scrollTop = editor.scrollHeight;
			return;
		}
		editor.scrollTop += caretScrollDelta(editor.getBoundingClientRect(), caret);
	});
}

watch(text, revealCaret, { flush: 'post' });
const offline = useComposerOffline();
const { emojiOpen, pinnedEmojis, toggleEmoji, chooseEmoji, dismissEmoji } = useComposerEmoji(textEditorEl, text);
let autocompleteInstance: Autocomplete | null = null;

const isSpeakMuted = computed(() => props.room?.isSpeakMuted ?? false);
const emojiDisabled = computed(() => isSpeakMuted.value || sending.value);
watch(emojiDisabled, disabled => {
	if (disabled) emojiOpen.value = false;
});
const canSend = computed(() => !pending.value && !isSpeakMuted.value && !replyUnavailable.value && (!!text.value.trim() || file.value != null));
const textareaPlaceholder = computed(() => isSpeakMuted.value ? i18n.ts._groupChat.mutedHint : props.room ? i18n.ts._messageCenter.typeGroup : i18n.ts._messageCenter.typeMessage);
const sendButtonTitle = computed(() => isSpeakMuted.value ? i18n.ts._groupChat.mutedHint : i18n.ts._groupChat.send);
const canMentionAll = computed(() => props.room?.myRole === 'owner' || props.room?.myRole === 'admin');

// A pending delivery and the next draft are separate, including after reload.
function persistDraft() {
	if (sessionChanged.value || unmounted) return;
	draftFailed.value = !draft.write({ replyId: replyId.value, text: text.value, file: file.value, pending: pending.value });
}

watch([text, file, replyId], persistDraft);

async function copyPending() {
	const content = pending.value?.text;
	if (!content) return;
	try {
		await navigator.clipboard.writeText(content);
		os.toast(i18n.ts.copiedToClipboard);
	} catch {
		await os.alert({ type: 'info', text: content });
	}
}

function dismissPending() {
	if (sending.value || !pending.value) return;
	draftFailed.value = !draft.acknowledge(pending.value.clientMessageId);
	pending.value = null;
	cannotRetry.value = false;
	sendError.value = '';
}

function checkSession() {
	if (sessionChanged.value || unmounted) return;
	if (matchesSession(owner, () => miLocalStorage.getItemAsJson('account'))) return;
	sessionChanged.value = true;
	window.location.reload();
}

function onStorage(event: StorageEvent) {
	if (event.key === 'account' || event.key === null) checkSession();
}

function onOnline() {
	if (sendError.value === i18n.ts._communityContent.chatOffline) {
		sendError.value = pending.value ? i18n.ts._communityContent.chatFailed : '';
	}
}

watch(isSpeakMuted, muted => {
	if (!muted && sendError.value === i18n.ts._communityContent.chatMuted) {
		sendError.value = pending.value ? i18n.ts._communityContent.chatFailed : '';
	}
});

function onPaste(ev: ClipboardEvent) {
	if (isSpeakMuted.value || !ev.clipboardData) return;

	const files = Array.from(ev.clipboardData.items).filter(item => item.kind === 'file');
	if (!files.length) return;
	ev.preventDefault();
	if (files.length > 1) {
		os.alert({ type: 'error', text: i18n.ts._groupChat.oneFile });
		return;
	}
	const pasted = files[0].getAsFile();
	if (!pasted) return;
	const dot = pasted.name.lastIndexOf('.');
	const ext = dot >= 0 ? pasted.name.slice(dot) : '';
	const name = formatTimeString(new Date(pasted.lastModified), 'yyyy-MM-dd HH-mm-ss') + ext;
	uploadFile(new File([pasted], name, { type: pasted.type }));
}

function uploadFile(source: File) {
	os.launchUploader([source], { multiple: false }).then(files => {
		if (!unmounted && files[0]) file.value = files[0];
	});
}

function onDragover(ev: DragEvent) {
	if (!ev.dataTransfer) return;
	if (isSpeakMuted.value) {
		ev.preventDefault();
		ev.dataTransfer.dropEffect = 'none';
		return;
	}

	const isFile = ev.dataTransfer.items[0]?.kind === 'file';
	if (isFile || checkDragDataType(ev, ['driveFiles'])) {
		ev.preventDefault();
		switch (ev.dataTransfer.effectAllowed) {
			case 'all':
			case 'uninitialized':
			case 'copy':
			case 'copyLink':
			case 'copyMove':
				ev.dataTransfer.dropEffect = 'copy';
				break;
			case 'linkMove':
			case 'move':
				ev.dataTransfer.dropEffect = 'move';
				break;
			default:
				ev.dataTransfer.dropEffect = 'none';
				break;
		}
	}
}

function onDrop(ev: DragEvent): void {
	if (!ev.dataTransfer) return;
	if (isSpeakMuted.value) {
		ev.preventDefault();
		ev.dataTransfer.dropEffect = 'none';
		return;
	}

	// ファイルだったら
	if (ev.dataTransfer.files.length === 1) {
		ev.preventDefault();
		uploadFile(ev.dataTransfer.files[0]);
		return;
	} else if (ev.dataTransfer.files.length > 1) {
		ev.preventDefault();
		os.alert({
			type: 'error',
			text: i18n.ts._groupChat.oneFile,
		});
		return;
	}

	//#region ドライブのファイル
	{
		const droppedData = getDragData(ev, 'driveFiles');
		if (droppedData != null) {
			if (droppedData.length === 1) file.value = droppedData[0];
			else os.toast(i18n.ts._groupChat.oneFile);
			ev.preventDefault();
		}
	}
	//#endregion
}

function onKeydown(ev: KeyboardEvent) {
	if (ev.isComposing) return;
	if (composing.value || justComposed || ev.key === 'Process' || ev.keyCode === 229) {
		if (ev.key === 'Enter') ev.preventDefault();
		return;
	}
	if (ev.key === 'Enter') {
		if (window.matchMedia('(pointer: coarse)').matches) {
			if (ev.ctrlKey || ev.metaKey) {
				ev.preventDefault();
				send();
			}
			return;
		}
		if (prefer.s['chat.sendOnEnter']) {
			if (!(ev.ctrlKey || ev.metaKey || ev.shiftKey)) {
				ev.preventDefault();
				send();
			}
		} else {
			if ((ev.ctrlKey || ev.metaKey)) {
				ev.preventDefault();
				send();
			}
		}
	}
}

function chooseFile(ev: PointerEvent) {
	selectFile({
		anchorElement: ev.currentTarget ?? ev.target,
		multiple: false,
		label: i18n.ts._groupChat.chooseFile,
	}).then(selectedFile => {
		if (!unmounted && selectedFile) file.value = selectedFile;
	});
}

function onChangeFile() {
	if (fileEl.value == null || fileEl.value.files == null) return;

	if (fileEl.value.files[0]) {
		uploadFile(fileEl.value.files[0]);
	}
}

async function send(retry = false) {
	if (unmounted || sending.value || composing.value || cannotRetry.value || isSpeakMuted.value || (retry ? !pending.value : !canSend.value)) return;
	checkSession();
	if (sessionChanged.value) return;
	if (!window.navigator.onLine) {
		sendError.value = i18n.ts._communityContent.chatOffline;
		return;
	}
	const originalLabel = replyLabel.value;
	const attempt = pending.value ?? newPendingMessage(text.value, file.value, replyId.value);
	if (!retry) {
		pending.value = attempt;
		cancelReply();
		emojiOpen.value = false;
		text.value = '';
		file.value = null;
		persistDraft();
	}

	const controller = new AbortController();
	const timeout = window.setTimeout(() => controller.abort(), 30000);
	const payload = { replyId: attempt.replyId, clientMessageId: attempt.clientMessageId, text: attempt.text || undefined, fileId: attempt.file?.id };
	sending.value = true;
	sendError.value = '';

	try {
		const confirmed = props.user
			? await misskeyApi('chat/messages/create-to-user', { toUserId: props.user.id, ...payload }, undefined, controller.signal)
			: await misskeyApi('chat/messages/create-to-room', { toRoomId: props.room!.id, ...payload }, undefined, controller.signal);
		draftFailed.value = !draft.acknowledge(attempt.clientMessageId);
		if (unmounted) return;
		pending.value = null;
		emit('confirmed', confirmed);
	} catch (err) {
		const code = err && typeof err === 'object' && 'code' in err ? err.code : null;
		const labels = i18n.ts._communityContent;
		if (canRestoreRejectedMessage(code, retry, { text: text.value, file: file.value, replyId: replyId.value })) {
			pending.value = null;
			text.value = attempt.text;
			file.value = attempt.file;
			if (attempt.replyId && code !== 'CHAT_REPLY_UNAVAILABLE') {
				replyId.value = attempt.replyId;
				replyLabel.value = originalLabel;
			}
		}
		cannotRetry.value = !!pending.value && (code === 'CHAT_REPLY_UNAVAILABLE' || code === 'CHAT_MESSAGE_CONFLICT' || code === 'NO_SUCH_FILE' || code === 'INVALID_PARAM');
		if (code === 'CHAT_REPLY_UNAVAILABLE') {
			sendError.value = labels.chatReplyUnavailable;
		} else if (code === 'CHAT_MESSAGE_CONFLICT') {
			sendError.value = labels.chatConflict;
		} else if (code === 'NO_SUCH_FILE') {
			sendError.value = labels.chatFileUnavailable;
		} else if (code === 'ROOM_PAUSED') {
			sendError.value = i18n.ts._roomModeration.paused;
			emit('permissionChanged');
		} else if (code === 'MUTED_IN_ROOM') {
			sendError.value = labels.chatMuted;
			emit('permissionChanged');
		} else if (code === 'CHAT_NOT_ALLOWED' || code === 'YOU_HAVE_BEEN_BLOCKED' || code === 'NO_SUCH_ROOM' || code === 'NO_SUCH_USER') {
			sendError.value = labels.chatForbidden;
			if (code === 'CHAT_NOT_ALLOWED' || code === 'NO_SUCH_ROOM') emit('permissionChanged');
		} else if (code === 'REPEATED_CHAT_LINK' || code === 'RATE_LIMIT_EXCEEDED' || code === 'MENTION_ALL_RATE_LIMITED') {
			sendError.value = i18n.ts.rateLimitExceeded;
		} else if (code === 'MENTION_ALL_FORBIDDEN' || code === 'ROLE_PERMISSION_DENIED') {
			sendError.value = i18n.ts.permissionDeniedErrorDescription;
		} else if (code === 'INVALID_PARAM') {
			sendError.value = i18n.ts.invalidParamErrorDescription;
		} else {
			sendError.value = window.navigator.onLine ? labels.chatFailed : labels.chatOffline;
		}
	} finally {
		window.clearTimeout(timeout);
		sending.value = false;
	}
}

function insertTextAtSelection(insertedText: string) {
	const selection = getTextSelectionRange();
	const before = text.value.substring(0, selection.start);
	const after = text.value.substring(selection.end);
	const separator = before !== '' && !/\s$/.test(before) ? ' ' : '';
	const nextText = `${before}${separator}${insertedText}${after}`;
	const nextPosition = before.length + separator.length + insertedText.length;

	text.value = nextText;
	nextTick(() => {
		textEditorEl.value?.focus();
		textEditorEl.value?.setSelectionRange(nextPosition, nextPosition);
	});
}

function mentionUser(user: Misskey.entities.UserLite) {
	const acct = user.host == null ? user.username : `${user.username}@${toASCII(user.host)}`;
	insertTextAtSelection(`@${acct} `);
}

function getTextSelectionRange() {
	return textEditorEl.value?.getSelectionRange() ?? {
		start: text.value.length,
		end: text.value.length,
	};
}

function preserveTextSelection() {
	textEditorEl.value?.rememberSelection();
}

onMounted(() => {
	if (textEditorEl.value != null) {
		autocompleteInstance = new Autocomplete(textEditorEl.value.getAutocompleteTarget(), text, undefined, {
			chatRoomId: props.room?.id,
			includeMentionAll: canMentionAll.value,
		});
	}

	window.visualViewport?.addEventListener('resize', revealCaret);
	window.addEventListener('online', onOnline);
	window.addEventListener('storage', onStorage);
	window.addEventListener('pageshow', checkSession);
});

onBeforeUnmount(() => {
	unmounted = true;
	window.visualViewport?.removeEventListener('resize', revealCaret);
	window.removeEventListener('online', onOnline);
	window.removeEventListener('storage', onStorage);
	window.removeEventListener('pageshow', checkSession);
	window.clearTimeout(compositionTimer);
	window.cancelAnimationFrame(caretFrame);
	if (autocompleteInstance) {
		autocompleteInstance.detach();
		autocompleteInstance = null;
	}
});

defineExpose({
	replyTo,
	replyDeleted,
	refreshReply,
	mentionUser,
});
</script>

<style lang="scss" module>
.reply {
	display: flex;
	align-items: center;
	gap: 8px;
	border-radius: 12px;
	background: var(--MI_THEME-accentedBg);
	margin-bottom: 6px;
	padding-inline-start: 12px;
	font-size: 13px;
	> i { color: var(--MI_THEME-accent); }
	> span { flex: 1; min-width: 0; }
	> button { width: 44px; height: 44px; flex: none; }
}

.root {
	box-sizing: border-box;
	padding: 10px max(10px, env(safe-area-inset-right, 0px)) calc(10px + env(safe-area-inset-bottom, 0px)) max(10px, env(safe-area-inset-left, 0px));
	background: var(--MI_THEME-bg);
	@container (min-width: 581px) { padding: 18px; }
}

.emojiPanel {
	margin-top: 8px;
	border-radius: 16px;
	border: 1px solid var(--MI_THEME-divider);
}

.button[aria-expanded=true] { color: var(--MI_THEME-accent); }

.offline, .sendError {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 0 10px 8px;
	line-height: 1.5;
	font-size: 13px;
	color: var(--MI_THEME-fgTransparentStrong);
}

.pending {
	display: flex;
	align-items: center;
	gap: 12px;
	color: var(--MI_THEME-fg);

	> span {
		flex: 1;
		min-width: 0;
	}

	> button {
		flex-shrink: 0;
		min-height: 44px;
	}
}

.bar {
	display: flex;
	align-items: flex-end;
	padding: 3px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 24px;
	box-shadow: 0 2px 8px color-mix(in srgb, var(--MI_THEME-fg) 3%, transparent);
	&:focus-within { border-color: var(--MI_THEME-accent); }
}

.editor {
	flex: 1;
	min-width: 0;
	min-height: 44px;
	max-height: min(140px, 32dvh);
	padding: 10px 0;
	font-size: 16px;
	line-height: 24px;
	background: transparent;
	color: var(--MI_THEME-fg);
	box-sizing: border-box;
	overflow-y: auto;
	overscroll-behavior: contain;
	white-space: pre-wrap;
	overflow-wrap: anywhere;

	[contenteditable=false] {
		vertical-align: middle;
		max-width: 100%;
		line-height: 1;
	}

	img {
		height: 20px;
		max-width: 100%;
		object-fit: contain;
	}
}

.file {
	display: flex;
	align-items: center;
	gap: 8px;
	max-width: 100%;
	min-height: 44px;
	padding: 4px 12px 4px 6px;
	margin-bottom: 6px;
	border-radius: 12px;
	background: var(--MI_THEME-panel);
	font-size: .9em;
	img { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; }
	span { min-width: 0; }
}

.button {
	flex: none;
	width: 44px;
	height: 44px;
	font-size: 21px;
	border-radius: 50%;

	&:hover {
		background: var(--MI_THEME-buttonBg);
	}
}

.send {
	color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
	background: var(--MI_THEME-primaryButton, var(--MI_THEME-accent));
	background-clip: padding-box;
	border: 4px solid transparent;
	&:hover { background-color: var(--MI_THEME-primaryButtonHover, var(--MI_THEME-accent)); }
	&:disabled { opacity: .72; }
}

@container chat-pane (max-width: 360px) {
	.button { width: 39px; }
}

@container chat-pane (max-height: 510px) {
	.editor { max-height: 20cqh; }
	.file img { width: 32px; height: 32px; }
	.file, .reply { margin-bottom: 3px; }
}

@container chat-pane (max-height: 300px) {
	.root {
		padding-block: 4px max(4px, env(safe-area-inset-bottom, 0px));
		padding-inline: max(10px, env(safe-area-inset-left, 0px)) max(10px, env(safe-area-inset-right, 0px));
	}
	.editor { max-height: 68px; }
}

@container chat-pane (max-height: 300px) and (min-width: 540px) {
	.root:has(> .reply) {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(300px, 2fr);
		align-items: center;
		column-gap: 8px;
		> :not(.bar, .reply) { grid-column: 1 / -1; grid-row: auto; }
		.reply { grid-column: 1; grid-row: 1; margin: 0; }
		.bar { grid-column: 2; grid-row: 1; }
	}
}
</style>
