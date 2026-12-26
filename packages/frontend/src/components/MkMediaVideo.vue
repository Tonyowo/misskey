<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	ref="playerEl"
	:class="[
		$style.root,
		cover && $style.tile,
		(video.isSensitive && prefer.s.highlightSensitiveMedia) && $style.sensitive,
	]"
	@contextmenu.stop="onContextmenu"
	@keydown.shift.f10.stop.prevent="showMenu"
>
	<button v-if="hide" type="button" :class="$style.hidden" @click="reveal">
		<div :class="$style.hiddenTextWrapper">
			<b v-if="video.isSensitive" style="display: block;"><i class="ti ti-eye-exclamation"></i> {{ i18n.ts.sensitive }}{{ prefer.s.dataSaver.media ? ` (${i18n.ts.video}${video.size ? ' ' + bytes(video.size) : ''})` : '' }}</b>
			<b v-else style="display: block;"><i class="ti ti-movie"></i> {{ prefer.s.dataSaver.media && video.size ? bytes(video.size) : i18n.ts.video }}</b>
			<span style="display: block;">{{ i18n.ts.clickToShow }}</span>
		</div>
	</button>

	<div v-else ref="playButton" role="button" tabindex="0" :aria-label="video.comment || video.name" :class="$style.videoRoot" @click="emit('mediaClick', $event)" @keydown.enter.self.prevent="emit('mediaClick', $event)" @keydown.space.self.prevent="emit('mediaClick', $event)">
		<img
			v-if="video.thumbnailUrl"
			:class="$style.video"
			:src="video.thumbnailUrl"
			loading="lazy"
			decoding="async"
			:alt="video.comment ?? undefined"
			@load="measurePoster"
		/>
		<video
			v-else
			:class="$style.video"
			:alt="video.comment"
			preload="metadata"
			playsinline
			@loadedmetadata="measurePoster"
		>
			<source v-if="nearViewport" :src="video.url">
		</video>
		<div :class="$style.playIconWrapper">
			<div :class="$style.playIcon">
				<i class="ti ti-player-play"></i>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import * as Misskey from 'misskey-js';
import type { MediaComponentExposes } from '@/types/media-component.js';
import bytes from '@/filters/bytes.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import * as os from '@/os.js';
import { getFileMenu } from '@/utility/get-file-menu.js';
import { shouldHideFileByDefault, canRevealFile } from '@/utility/sensitive-file.js';

const props = defineProps<{
	video: Misskey.entities.DriveFile;
	cover?: boolean;
}>();

const emit = defineEmits<{
	(event: 'ratio', value: number): void;
	(event: 'mediaClick', ev: PointerEvent | KeyboardEvent): void;
}>();

// eslint-disable-next-line vue/no-setup-props-reactivity-loss
const hide = ref(shouldHideFileByDefault(props.video));

// A metadata request can download much of a video when the source lacks range support.
const playerEl = useTemplateRef('playerEl');
const playButton = useTemplateRef('playButton');
const nearViewport = ref(typeof IntersectionObserver === 'undefined');
let observer: IntersectionObserver | undefined;

onMounted(() => {
	if (props.video.thumbnailUrl) {
		nearViewport.value = true;
		return;
	}
	if (nearViewport.value || !playerEl.value) return;
	observer = new IntersectionObserver(entries => {
		if (!entries.some(entry => entry.isIntersecting)) return;
		nearViewport.value = true;
		observer?.disconnect();
	}, { rootMargin: '400px 0px' });
	observer.observe(playerEl.value);
});

onBeforeUnmount(() => observer?.disconnect());

function measurePoster(event: Event) {
	const el = event.currentTarget as HTMLImageElement | HTMLVideoElement;
	const width = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
	const height = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
	if (!props.cover && width && height) emit('ratio', width / height);
}

async function reveal(event: MouseEvent) {
	const trigger = event.currentTarget;
	if (!(await canRevealFile(props.video))) {
		return;
	}

	const restoreFocus = trigger === window.document.activeElement;
	hide.value = false;
	if (restoreFocus) {
		await nextTick();
		playButton.value?.focus({ preventScroll: true });
	}
}

function showMenu(ev: KeyboardEvent) {
	os.popupMenu(getFileMenu(props.video, (newHide) => { hide.value = newHide; }), (ev.currentTarget ?? ev.target ?? undefined) as HTMLElement | undefined);
}

function onContextmenu(ev: PointerEvent) {
	os.contextMenu(getFileMenu(props.video, (newHide) => { hide.value = newHide; }), ev);
}

defineExpose<MediaComponentExposes>({
	isRevealed: () => !hide.value,
});
</script>

<style lang="scss" module>
.root {
	container-type: inline-size;
	position: relative;
	overflow: clip;

	.hidden:focus-visible,
	.videoRoot:focus-visible {
		outline: 2px solid var(--MI_THEME-accent);
		outline-offset: -3px;
	}

	&:hover {
		.playIcon {
			scale: 1.2;
		}
	}
}

.sensitive {
	position: relative;

	&::after {
		content: "";
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		border-radius: inherit;
		box-shadow: inset 0 0 0 4px var(--MI_THEME-warn);
	}
}

.hidden {
	width: 100%;
	height: 100%;
	background: #000;
	border: none;
	outline: none;
	font: inherit;
	color: inherit;
	cursor: pointer;
	padding: 12px 0;
	display: flex;
	align-items: center;
	justify-content: center;
}

.hiddenTextWrapper {
	text-align: center;
	font-size: 0.8em;
	color: #fff;
}

.videoRoot {
	background: #000;
	position: relative;
	width: 100%;
	height: 100%;
	object-fit: contain;
}

.video {
	display: block;
	height: 100%;
	width: 100%;
	object-fit: contain;
}

.playIconWrapper {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
	display: grid;
	place-items: center;
}

.playIcon {
	display: grid;
	place-items: center;
	width: 50px;
	height: 50px;
	border-radius: 100%;
	font-size: 120%;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	scale: 1;
	transition: scale 100ms ease;
}

.tile {
	.video { object-fit: cover; }
	.playIcon { width: 36px; height: 36px; font-size: 1em; }
}
</style>
