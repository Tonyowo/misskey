<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	v-if="note && !note.deletedAt && !note.isHidden"
	data-preview-scope
	:class="[$style.root, quote && $style.quote, replyPreview && $style.preview]"
	:role="quote ? 'link' : undefined"
	:tabindex="quote ? 0 : undefined"
	:aria-label="quote ? i18n.ts._communityViewing.detail : undefined"
	@click="onClick"
	@keydown.enter.self="openOriginal"
>
	<MkAvatar :class="[$style.avatar, !quote && !replyPreview && prefer.s.useStickyIcons ? $style.useSticky : null]" :user="note.user" link preview/>
	<div :class="$style.main">
		<MkNoteHeader :class="$style.header" :note="note" :mini="true"/>
		<div :class="$style.content">
			<p v-if="hasCw" :class="$style.cw">
				<span v-if="episodeWarning">{{ i18n.ts._watchlist.ahead }} </span>
				<Mfm v-else-if="note.cw != ''" style="margin-right: 8px;" :text="note.cw ?? ''" :author="note.user" :nyaize="'respect'" :emojiUrls="note.emojis"/>
				<MkCwButton v-model="showContent" :text="note.text" :files="note.files" :poll="note.poll"/>
			</p>
			<div v-if="!hasCw || showContent">
				<MkSubNoteContent :class="$style.text" :note="note" :omitFiles="quote" :hideReplyLink="replyPreview"/>
				<MkMediaList v-if="media.images.length" data-note-click-ignore :class="$style.images" :mediaList="media.images" :user="note.user"/>
				<details v-if="media.other.length" data-note-click-ignore :open="filesOpen" :class="$style.files" @toggle="onToggle">
					<summary>
						<span v-if="media.sensitive"><i class="ti ti-eye-off" aria-hidden="true"></i> {{ i18n.ts.sensitive }} · </span>
						{{ i18n.tsx.withNFiles({ n: media.other.length }) }}
					</summary>
					<MkMediaList v-if="filesOpen" :mediaList="media.other" :user="note.user"/>
				</details>
			</div>
		</div>
	</div>
</div>
<div v-else :class="$style.deleted">
	<i class="ti ti-info-circle" aria-hidden="true"></i> {{ deleted ? i18n.ts.deletedNote : missingNoteLabel(note) }}
</div>
</template>

<script lang="ts" setup>
import { useEpisodeWarning } from '@/composables/use-watchlist.js';
import { computed, ref, reactive, watch, inject } from 'vue';
import * as Misskey from 'misskey-js';
import MkMediaList from '@/components/MkMediaList.vue';
import { DI } from '@/di.js';
import { useRouter } from '@/router.js';
import { shouldOpenNoteOnClick } from '@/utility/note-click.js';
import { isPreviewable } from '@/utility/lightbox.js';
import MkNoteHeader from '@/components/MkNoteHeader.vue';
import MkSubNoteContent from '@/components/MkSubNoteContent.vue';
import MkCwButton from '@/components/MkCwButton.vue';
import { missingNoteLabel } from '@/utility/archived-content.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { useNoteCapture } from '@/composables/use-note-capture.js';
import { useGlobalEvent } from '@/events.js';
import { deepClone } from '@/utility/clone.js';

const props = defineProps<{
	note: Misskey.entities.Note | null;
	live?: boolean;
	quote?: boolean;
	replyPreview?: boolean;
}>();

const router = useRouter();
const mock = inject(DI.mock, false);
const showContent = ref(false);
const liveNote = props.live && props.note ? reactive(deepClone(props.note)) : null;
const deleted = ref(false);
const note = computed(() => deleted.value ? null : props.live ? liveNote : props.note);

function openOriginal() {
	if (!props.quote || !note.value || mock) return;
	router.push('/notes/:noteId/:initialTab?', { params: { noteId: note.value.id } });
}

function onClick(event: MouseEvent) {
	if (props.quote && shouldOpenNoteOnClick(event)) openOriginal();
}

const episodeWarning = useEpisodeWarning(() => note.value?.tags, showContent);
const hasCw = computed(() => episodeWarning.value || note.value?.cw != null);
const filesOpen = ref(false);
const media = computed(() => {
	const images: Misskey.entities.DriveFile[] = [];
	const other: Misskey.entities.DriveFile[] = [];
	const current = note.value;
	let sensitive = false;
	if (props.quote && current && !current.deletedAt && !current.isHidden) {
		for (const file of current.files ?? []) {
			const restricted = file.isSensitive || current.channel?.isSensitive;
			if (restricted) sensitive = true;
			if (!restricted && file.type.startsWith('image/') && isPreviewable(file.type)) {
				images.push(file);
			} else {
				other.push(file);
			}
		}
	}
	return { images, other, sensitive };
});

function onToggle(event: Event) {
	const target = event.currentTarget as HTMLDetailsElement;
	if (target.isConnected) filesOpen.value = target.open;
}

watch(showContent, () => {
	filesOpen.value = false;
});

watch(() => [note.value?.id, note.value?.cw, note.value?.updatedAt, note.value?.files], () => {
	showContent.value = false;
	filesOpen.value = false;
});

if (props.quote || props.replyPreview || liveNote) {
	useGlobalEvent('noteDeleted', id => {
		if (id === note.value?.id) deleted.value = true;
	});
}

if (liveNote) {
	useNoteCapture({ note: liveNote, parentNote: null, forceCapture: true }).subscribe();
	useGlobalEvent('noteUpdated', updated => {
		if (updated.id !== liveNote.id) return;
		showContent.value = false;
		Object.assign(liveNote, deepClone(updated));
	});
	watch(() => props.note, updated => {
		if (!updated || updated.id !== liveNote.id) return;
		showContent.value = false;
		Object.assign(liveNote, deepClone(updated));
	});
}
</script>

<style lang="scss" module>
.root {
	display: flex;
	margin: 0;
	padding: 0;
	font-size: 0.95em;
}

.avatar {
	flex-shrink: 0;
	display: block;
	margin: 0 10px 0 0;
	width: 34px;
	height: 34px;
	border-radius: 8px;

	&.useSticky {
		position: sticky !important;
		top: calc(16px + var(--MI-stickyTop, 0px));
	}
}

.main {
	flex: 1;
	min-width: 0;
}

.header {
	margin-bottom: 2px;
}

.cw {
	cursor: default;
	display: block;
	margin: 0;
	padding: 0;
	overflow-wrap: break-word;
}

.text {
	cursor: default;
	margin: 0;
	padding: 0;
}

@container (min-width: 250px) {
	.avatar {
		margin: 0 10px 0 0;
		width: 40px;
		height: 40px;
	}
}

@container (min-width: 350px) {
	.avatar {
		margin: 0 10px 0 0;
		width: 44px;
		height: 44px;
	}
}

@container (min-width: 500px) {
	.avatar {
		margin: 0 12px 0 0;
		width: 48px;
		height: 48px;
	}
}

.root.preview {
	.avatar { width: 30px; height: 30px; }
	.header { margin-bottom: 5px; }
}

.root.quote {
	display: grid;
	grid-template-columns: 24px minmax(0, 1fr);
	align-items: center;
	gap: 7px 8px;
	padding: 12px 14px;
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 18%, var(--MI_THEME-panel));
	border-radius: 16px;
	background: var(--MI_THEME-panel);
	font-size: .94rem;
	line-height: 1.55;
	--note-account-size: .89em;
	cursor: pointer;

	&:hover, &:focus-visible {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 50%, var(--MI_THEME-divider));
	}
	.text { cursor: pointer; }

	.avatar { width: 24px; height: 24px; margin: 0; }
	.main { display: contents; }
	.header { min-width: 0; overflow: hidden; margin: 0; }
	.content { grid-column: 1 / -1; min-width: 0; }
	.images { margin-top: 8px; }
	.text:empty + .images { margin-top: 0; }
	.files {
		margin-top: 8px;
		border-radius: 12px;
		background: var(--MI_THEME-bg);
	}
	.files summary {
		cursor: pointer;
		padding: 12px;
		font-size: .9em;
		font-weight: 600;
	}

	@container (max-width: 380px) {
		padding: 10px;
		font-size: .9rem;
		border-radius: 14px;
	}
}

.deleted {
	padding: 14px;
	font-size: 0.9em;
	line-height: 1.6;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	background: var(--MI_THEME-bg);
	border-radius: 10px;
}
</style>
