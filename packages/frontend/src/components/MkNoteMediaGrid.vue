<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<template v-if="!hardMuted && !note.isHidden">
	<MkContentHidden v-if="hidden" :class="$style.notice" :rule="hidden" @reveal="revealNote"/>
	<button v-else-if="folded" class="_button" :class="$style.notice" type="button" @click="showContent = true">
		<i class="ti ti-eye-off" aria-hidden="true"></i> {{ i18n.ts.clickToShow }}
	</button>
	<template v-for="file in note.files" v-else :key="file.id">
		<button
			v-if="isHiding(file)"
			type="button"
			class="_button"
			:class="[$style.filePreview, { [$style.square]: square }]"
			:data-scroll-anchor="`${note.id}:${file.id}`"
			@click="reveal(file)"
		>
			<MkDriveFileThumbnail
				:file="file"
				fit="cover"
				:highlightWhenSensitive="prefer.s.highlightSensitiveMedia"
				:forceBlurhash="true"
				:large="true"
				:class="$style.file"
			/>
			<div :class="$style.sensitive">
				<div>
					<div v-if="file.isSensitive"><i class="ti ti-eye-exclamation"></i> {{ i18n.ts.sensitive }}{{ prefer.s.dataSaver.media && file.size ? ` (${bytes(file.size)})` : '' }}</div>
					<div v-else><i class="ti ti-photo"></i> {{ prefer.s.dataSaver.media && file.size ? bytes(file.size) : i18n.ts.image }}</div>
					<div>{{ i18n.ts.clickToShow }}</div>
				</div>
			</div>
		</button>
		<MkA v-else :class="[$style.filePreview, { [$style.square]: square }]" :data-scroll-anchor="`${note.id}:${file.id}`" :to="notePage(note)">
			<MkDriveFileThumbnail
				:file="file"
				fit="cover"
				:highlightWhenSensitive="prefer.s.highlightSensitiveMedia"
				:large="true"
				:class="$style.file"
			/>
		</MkA>
	</template>
</template>
</template>

<script lang="ts" setup>
import { useEpisodeWarning } from '@/composables/use-watchlist.js';
import { computed, ref, onDeactivated, watch } from 'vue';
import { $i } from '@/i.js';
import { checkNoteWordMute } from '@/composables/use-note.js';
import { useTemporaryHide } from '@/utility/temporary-hide.js';
import MkContentHidden from '@/components/MkContentHidden.vue';
import * as Misskey from 'misskey-js';
import { notePage } from '@@/js/note.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { shouldHideFileByDefault, canRevealFile } from '@/utility/sensitive-file.js';
import bytes from '@/filters/bytes.js';

import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';

const props = defineProps<{
	note: Misskey.entities.Note;
	square?: boolean;
}>();

const { hidden, reveal: revealNote } = useTemporaryHide(() => props.note);
const hardMuted = computed(() => $i && checkNoteWordMute(props.note, $i, $i.hardMutedWords));
const showContent = ref(false);
const episodeWarning = useEpisodeWarning(() => props.note.tags, showContent);
const folded = computed(() => !showContent.value && (episodeWarning.value || props.note.cw != null || ($i && checkNoteWordMute(props.note, $i, $i.mutedWords))));
const showingFiles = ref<Set<string>>(new Set());

function resetVisibility() {
	showContent.value = false;
	showingFiles.value.clear();
}

onDeactivated(resetVisibility);
watch([() => props.note.id, () => props.note.cw, () => $i?.mutedWords], resetVisibility);

function isHiding(file: Misskey.entities.DriveFile) {
	if (shouldHideFileByDefault(file) && !showingFiles.value.has(file.id)) {
		if (!file.isSensitive && !file.type.startsWith('image/')) {
			return false;
		}
		return true;
	}
	return false;
}

async function reveal(file: Misskey.entities.DriveFile) {
	if (!(await canRevealFile(file))) {
		return;
	}

	showingFiles.value.add(file.id);
}
</script>

<style lang="scss" module>
.notice {
	grid-column: 1 / -1;
	min-height: 44px;
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
}

.square {
	width: 100%;
	height: auto;
	aspect-ratio: 1;
}

.filePreview {
	position: relative;
	height: 128px;
	border-radius: calc(var(--MI-radius) / 2);
	overflow: clip;

	&:hover {
		text-decoration: none;
	}

	&.square {
		height: 100%;
	}
}

.file {
	width: 100%;
	height: 100%;
	border-radius: calc(var(--MI-radius) / 2);
}

.sensitive {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
	display: grid;
  place-items: center;
	font-size: 0.8em;
	text-align: center;
	padding: 8px;
	border-radius: calc(var(--MI-radius) / 2);
	box-sizing: border-box;
	color: #fff;
	background: rgba(0, 0, 0, 0.5);
	backdrop-filter: blur(5px);
	cursor: pointer;
}
</style>
