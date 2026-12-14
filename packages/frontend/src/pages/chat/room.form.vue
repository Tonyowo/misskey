<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	ref="rootEl"
	:class="$style.root"
	@dragover.stop="onDragover"
	@drop.stop="onDrop"
>
	<button v-if="file" class="_button _nowrap" :class="$style.file" :aria-label="i18n.ts.remove + ' ' + file.name" @click="file = null">
		<i class="ti ti-paperclip" aria-hidden="true"></i> {{ file.name }} <i class="ti ti-x" aria-hidden="true"></i>
	</button>
	<div :class="$style.bar" @compositionstart="composing = true" @compositionend="finishComposition">
		<button class="_button" :aria-label="i18n.ts.selectFile" :class="$style.button" @click="chooseFile"><i class="ti ti-photo-plus" aria-hidden="true"></i></button>
		<MkPostFormTextEditor
			ref="textEditorEl"
			v-model="text"
			:class="$style.editor"
			:aria-label="textareaPlaceholder"
			:placeholder="textareaPlaceholder"
			:readonly="textareaReadOnly || isSpeakMuted"
			@keydown="onKeydown"
			@paste="onPaste"
		/>
		<button class="_button" :class="$style.button" :aria-label="i18n.ts.emoji" :disabled="isSpeakMuted" @pointerdown.prevent="preserveTextSelection" @click="openEmoji"><i class="ti ti-mood-happy" aria-hidden="true"></i></button>
		<button class="_button" :class="[$style.button, $style.send]" :disabled="!canSend || sending || composing" :aria-label="sendButtonTitle" :title="sendButtonTitle" @pointerdown.prevent @click="send">
			<i v-if="!sending" class="ti ti-send" aria-hidden="true"></i><MkLoading v-else :em="true"/>
		</button>
	</div>
	<input ref="fileEl" style="display: none;" type="file" @change="onChangeFile"/>
</div>
</template>

<script lang="ts" setup>
import { onMounted, watch, ref, shallowRef, computed, nextTick, onBeforeUnmount, useTemplateRef } from 'vue';
import * as Misskey from 'misskey-js';
import { caretScrollDelta } from './mobile-layout.js';
import { i18n } from '@/i18n.js';
import { toASCII } from 'punycode.js';
import { formatTimeString } from '@/utility/format-time-string.js';
import { selectFile } from '@/utility/drive.js';
import * as os from '@/os.js';
import { miLocalStorage } from '@/local-storage.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { prefer } from '@/preferences.js';
import { Autocomplete } from '@/utility/autocomplete.js';
import { emojiPicker } from '@/utility/emoji-picker.js';
import { checkDragDataType, getDragData } from '@/drag-and-drop.js';
import MkPostFormTextEditor from '@/components/MkPostFormTextEditor.vue';

const props = defineProps<{
	user?: Misskey.entities.UserDetailed | null;
	room?: Misskey.entities.ChatRoom | null;
}>();

const rootEl = useTemplateRef<HTMLElement>('rootEl');
const textEditorEl = useTemplateRef<InstanceType<typeof MkPostFormTextEditor>>('textEditorEl');
const fileEl = shallowRef<HTMLInputElement>();

const text = ref<string>('');
const file = ref<Misskey.entities.DriveFile | null>(null);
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
const textareaReadOnly = ref(false);
let autocompleteInstance: Autocomplete | null = null;

const isSpeakMuted = computed(() => props.room?.isSpeakMuted ?? false);
const canSend = computed(() => !isSpeakMuted.value && ((text.value != null && text.value !== '') || file.value != null));
const textareaPlaceholder = computed(() => isSpeakMuted.value ? '你已被禁言，暂时无法发言' : '输入消息');
const sendButtonTitle = computed(() => isSpeakMuted.value ? '你已被禁言，暂时无法发言' : '发送');
const canMentionAll = computed(() => props.room?.myRole === 'owner' || props.room?.myRole === 'admin');

function getDraftKey() {
	return props.user ? 'user:' + props.user.id : 'room:' + props.room?.id;
}

watch([text, file], saveDraft);

async function onPaste(ev: ClipboardEvent) {
	if (!ev.clipboardData) return;

	const pastedFileName = 'yyyy-MM-dd HH-mm-ss [{{number}}]';

	const clipboardData = ev.clipboardData;
	const items = clipboardData.items;

	if (items.length === 1) {
		if (items[0].kind === 'file') {
			ev.preventDefault();
			const pastedFile = items[0].getAsFile();
			if (!pastedFile) return;
			const lio = pastedFile.name.lastIndexOf('.');
			const ext = lio >= 0 ? pastedFile.name.slice(lio) : '';
			const formattedName = formatTimeString(new Date(pastedFile.lastModified), pastedFileName).replace(/{{number}}/g, '1') + ext;
			const renamedFile = new File([pastedFile], formattedName, { type: pastedFile.type });
			os.launchUploader([renamedFile], { multiple: false }).then(driveFiles => {
				file.value = driveFiles[0];
			});
		}
	} else {
		if (items[0].kind === 'file') {
			ev.preventDefault();
			os.alert({
				type: 'error',
				text: '只能附加一个文件。',
			});
		}
	}
}

function onDragover(ev: DragEvent) {
	if (!ev.dataTransfer) return;

	const isFile = ev.dataTransfer.items[0].kind === 'file';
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

	// ファイルだったら
	if (ev.dataTransfer.files.length === 1) {
		ev.preventDefault();
		os.launchUploader([Array.from(ev.dataTransfer.files)[0]], { multiple: false }).then(driveFiles => {
			file.value = driveFiles[0];
		});
		return;
	} else if (ev.dataTransfer.files.length > 1) {
		ev.preventDefault();
		os.alert({
			type: 'error',
			text: '只能附加一个文件。',
		});
		return;
	}

	//#region ドライブのファイル
	{
		const droppedData = getDragData(ev, 'driveFiles');
		if (droppedData != null) {
			file.value = droppedData[0];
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
		label: '选择文件',
	}).then(selectedFile => {
		file.value = selectedFile;
	});
}

function onChangeFile() {
	if (fileEl.value == null || fileEl.value.files == null) return;

	if (fileEl.value.files[0]) {
		os.launchUploader(Array.from(fileEl.value.files), { multiple: false }).then(driveFiles => {
			file.value = driveFiles[0];
		});
	}
}

async function send() {
	if (!canSend.value || sending.value || composing.value) return;
	const sentText = text.value;
	const sentFile = file.value;

	sending.value = true;

	try {
		if (props.user) {
			await misskeyApi('chat/messages/create-to-user', {
				toUserId: props.user.id,
				text: sentText || undefined,
				fileId: sentFile?.id,
			});
		} else if (props.room) {
			await os.apiWithDialog('chat/messages/create-to-room', {
				toRoomId: props.room.id,
				text: sentText || undefined,
				fileId: sentFile?.id,
			}, undefined, {
				'67512792-fd66-4f82-a4ac-44ec9c75005e': {
					title: '群聊发言',
					text: '你已被禁言，暂时无法发送消息。',
				},
			});
		}
		// Preserve the next message typed while waiting for the server.
		if (text.value.startsWith(sentText)) text.value = text.value.slice(sentText.length);
		if (file.value === sentFile) file.value = null;
	} catch (err) {
		console.error(err);
	} finally {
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

function saveDraft() {
	if (!text.value && !file.value) return deleteDraft();
	const drafts = JSON.parse(miLocalStorage.getItem('chatMessageDrafts') || '{}');

	drafts[getDraftKey()] = {
		updatedAt: new Date(),
		data: {
			text: text.value,
			file: file.value,
		},
	};

	miLocalStorage.setItem('chatMessageDrafts', JSON.stringify(drafts));
}

function deleteDraft() {
	const drafts = JSON.parse(miLocalStorage.getItem('chatMessageDrafts') || '{}');

	delete drafts[getDraftKey()];

	miLocalStorage.setItem('chatMessageDrafts', JSON.stringify(drafts));
}

function getTextSelectionRange() {
	return textEditorEl.value?.getSelectionRange() ?? {
		start: text.value.length,
		end: text.value.length,
	};
}

function openEmoji(ev: MouseEvent) {
	ev.preventDefault();
	ev.stopPropagation();
	preserveTextSelection();

	const anchorElement = ev.currentTarget instanceof HTMLElement ? ev.currentTarget : rootEl.value;
	if (anchorElement == null) return;

	textareaReadOnly.value = true;

	const selection = getTextSelectionRange();
	let pos = selection.start;
	let posEnd = selection.end;
	textEditorEl.value?.getRootEl()?.blur();

	emojiPicker.show(
		anchorElement,
		emoji => {
			const textBefore = text.value.substring(0, pos);
			const textAfter = text.value.substring(posEnd);
			text.value = textBefore + emoji + textAfter;
			pos += emoji.length;
			posEnd = pos;
		},
		() => {
			textareaReadOnly.value = false;
			nextTick(() => {
				textEditorEl.value?.focus();
				textEditorEl.value?.setSelectionRange(pos, posEnd);
				revealCaret();
			});
		},
		{ preferType: 'popup' },
	);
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

	// 書きかけの投稿を復元
	const draft = JSON.parse(miLocalStorage.getItem('chatMessageDrafts') || '{}')[getDraftKey()];
	if (draft) {
		text.value = draft.data.text;
		file.value = draft.data.file;
	}
});

onBeforeUnmount(() => {
	window.clearTimeout(compositionTimer);
	window.cancelAnimationFrame(caretFrame);
	if (autocompleteInstance) {
		autocompleteInstance.detach();
		autocompleteInstance = null;
	}
});

defineExpose({
	mentionUser,
});
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	padding: 8px max(6px, env(safe-area-inset-right, 0px)) calc(8px + env(safe-area-inset-bottom, 0px)) max(6px, env(safe-area-inset-left, 0px));
	background: var(--MI_THEME-panel);
	border-top: 1px solid var(--MI_THEME-divider);
}

.bar {
	display: flex;
	align-items: flex-end;
}

.editor {
	flex: 1;
	min-width: 0;
	min-height: 44px;
	max-height: min(140px, 32dvh);
	padding: 10px 12px;
	font-size: 16px;
	line-height: 24px;
	border-radius: 18px;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	box-sizing: border-box;
	overflow-y: auto;
	overscroll-behavior: contain;
	white-space: pre-wrap;
	overflow-wrap: anywhere;

	&:focus-visible {
		box-shadow: inset 0 0 0 1px var(--MI_THEME-accent);
	}

	:deep([contenteditable=false]) {
		vertical-align: middle;
		max-width: 100%;
		line-height: 1;
	}

	:deep(img) {
		height: 20px;
		max-width: 100%;
		object-fit: contain;
	}
}

.file {
	max-width: 100%;
	padding: 10px;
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
	color: var(--MI_THEME-fgOnAccent);
	background: var(--MI_THEME-accent);

	&:hover {
		background: var(--MI_THEME-accent);
	}

	&:disabled {
		color: var(--MI_THEME-fg);
		background: var(--MI_THEME-buttonBg);
	}
}
</style>
