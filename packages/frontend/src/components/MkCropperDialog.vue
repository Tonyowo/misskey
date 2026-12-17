<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialogEl"
	editor
	:width="800"
	:height="610"
	:okButtonDisabled="loading || failed || saving"
	:scroll="false"
	:withOkButton="true"
	@esc="cancel()"
	@close="cancel()"
	@ok="ok()"
	@closed="emit('closed')"
>
	<template #header>{{ i18n.ts.cropImage }}</template>
	<div class="mk-cropper-dialog" :style="`--vw: 100%; --vh: 100%;`">
		<Transition name="fade">
			<div v-if="loading" class="loading">
				<MkLoading/>
			</div>
		</Transition>
		<div class="container">
			<img ref="imgEl" alt="" :src="imgUrl" style="display: none;" @error="failed = true; loading = false">
		</div>
		<div v-if="failed" role="alert">{{ i18n.ts.somethingHappened }}</div>
		<div v-else class="controls">
			<div v-if="aspectRatio == null" class="ratios" role="group" :aria-label="labels.ratio">
				<button v-for="item in ratios" :key="item.label" class="_button" type="button" :aria-pressed="ratio === item.value" :disabled="loading || saving" @click="setRatio(item.value)">{{ item.label }}</button>
			</div>
			<div class="zoom">
				<label>{{ labels.zoom }} <input type="range" :min="Math.min(1, zoom)" :max="Math.max(4, zoom)" step="0.05" :value="zoom" :disabled="loading || saving" @input="setZoom"/></label>
				<button class="_button" type="button" :disabled="loading || saving" @click="reset">{{ i18n.ts.reset }}</button>
			</div>
		</div>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup generic="F extends File | Blob">
import { onMounted, useTemplateRef, ref, onUnmounted } from 'vue';
import * as os from '@/os.js';
import Cropper from 'cropperjs';
import tinycolor from 'tinycolor2';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { themeManager } from '@/theme.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	imageFile: F;
	aspectRatio: number | null;
	uploadFolder?: string | null;
}>();

const emit = defineEmits<{
	(ev: 'ok', cropped: F): void;
	(ev: 'cancel'): void;
	(ev: 'closed'): void;
}>();

const imgUrl = URL.createObjectURL(props.imageFile);
const dialogEl = useTemplateRef('dialogEl');
const imgEl = useTemplateRef('imgEl');
let cropper: Cropper | null = null;
const loading = ref(true);

const failed = ref(false);
const saving = ref(false);
const labels = i18n.ts._communityEditor;
const ratios = [
	{ label: labels.free, value: null },
	{ label: '1:1', value: 1 },
	{ label: '4:3', value: 4 / 3 },
	{ label: '16:9', value: 16 / 9 },
];
const ratio = ref(props.aspectRatio);
const zoom = ref(1);

let baseScale = 1;

function fitSelection(value: number | null) {
	const selection = cropper?.getCropperSelection();
	const canvas = cropper?.getCropperCanvas()?.getBoundingClientRect();
	const image = cropper?.getCropperImage()?.getBoundingClientRect();
	if (!selection || !canvas || !image) return;
	const left = Math.max(image.left, canvas.left);
	const top = Math.max(image.top, canvas.top);
	const availableWidth = Math.min(image.right, canvas.right) - left;
	const availableHeight = Math.min(image.bottom, canvas.bottom) - top;
	if (availableWidth <= 0 || availableHeight <= 0) return;
	const aspect = value ?? availableWidth / availableHeight;
	const width = Math.min(availableWidth, availableHeight * aspect) * .9;
	const height = width / aspect;
	selection.$change(left - canvas.left + (availableWidth - width) / 2, top - canvas.top + (availableHeight - height) / 2, width, height, aspect);
}

function setRatio(value: number | null) {
	const selection = cropper?.getCropperSelection();
	if (!selection) return;
	ratio.value = value;
	selection.aspectRatio = value ?? NaN;
	fitSelection(value);
}

function syncZoom(event: Event) {
	const matrix = (event as CustomEvent<{ matrix: number[] }>).detail.matrix;
	zoom.value = Math.hypot(matrix[0], matrix[1]) / baseScale;
}

function setZoom(event: Event) {
	const next = (event.target as HTMLInputElement).valueAsNumber;
	if (zoom.value > 0) cropper?.getCropperImage()?.$scale(next / zoom.value);
}

function reset() {
	const image = cropper?.getCropperImage();
	if (!image) return;
	image.$resetTransform().$center('contain');
	baseScale = image.$getTransform()[0];
	zoom.value = 1;
	setRatio(props.aspectRatio);
}

async function ok() {
	const image = cropper?.getCropperImage();
	const selection = cropper?.getCropperSelection();
	if (loading.value || failed.value || saving.value || !image || !selection) return;
	saving.value = true;
	try {
		const scale = image.getBoundingClientRect().width / image.clientWidth;
		const width = selection.getBoundingClientRect().width / scale;
		if (!Number.isFinite(width) || width <= 0) throw new Error();
		const canvas = await selection.$toCanvas({ width });
		const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
		if (!blob) throw new Error();
		const result = props.imageFile instanceof File ? new File([blob], props.imageFile.name, { type: blob.type }) : blob;
		emit('ok', result as F);
		dialogEl.value?.close();
	} catch {
		os.alert({ type: 'error', text: i18n.ts.somethingHappened });
	} finally {
		saving.value = false;
	}
}

function cancel() {
	if (saving.value) return;
	emit('cancel');
	if (dialogEl.value != null) dialogEl.value.close();
}

onMounted(async () => {
	if (!imgEl.value) return;
	cropper = new Cropper(imgEl.value);
	const image = cropper.getCropperImage()!;
	const selection = cropper.getCropperSelection()!;
	selection.themeColor = tinycolor(themeManager.currentCompiledTheme!.accent).toHexString();
	selection.outlined = true;
	try {
		await image.$ready();
		if (!cropper) return;
		reset();
		image.addEventListener('transform', syncZoom);
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
});

onUnmounted(() => {
	cropper?.getCropperImage()?.removeEventListener('transform', syncZoom);
	cropper?.destroy();
	cropper = null;
	URL.revokeObjectURL(imgUrl);
});
</script>

<style lang="scss" scoped>
.fade-enter-active,
.fade-leave-active {
	transition: opacity 0.5s ease 0.5s;
}
.fade-enter-from,
.fade-leave-to {
	opacity: 0;
}

.mk-cropper-dialog {
	display: flex;
	flex-direction: column;
	width: var(--vw);
	height: var(--vh);
	position: relative;

	> .loading {
		position: absolute;
		z-index: 10;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		-webkit-backdrop-filter: var(--MI-blur, blur(10px));
		backdrop-filter: var(--MI-blur, blur(10px));
		background: rgba(0, 0, 0, 0.5);
	}

	padding: 16px 20px 0;
	box-sizing: border-box;

	.controls { flex: none; padding-top: 12px; }
	.ratios, .zoom, .zoom label { display: flex; align-items: center; gap: 8px; }
	.zoom label, .zoom input { flex: 1; min-width: 0; }
	.zoom input { accent-color: var(--MI_THEME-accent); }
	.controls button { min-height: 44px; padding-inline: 12px; border-radius: 24px; }
	.ratios { overflow-x: auto; }
	.ratios button { flex: none; background: var(--MI_THEME-bg); }
	.ratios [aria-pressed=true] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); font-weight: 600; }
	.zoom button { color: var(--MI_THEME-accent); }

	> .container {
		min-height: 0;
		overflow: clip;
		border-radius: 14px;
		flex: 1;
		width: 100%;
		height: 100%;

		> ::v-deep(cropper-canvas) {
			width: 100%;
			height: 100%;

			> cropper-selection > cropper-handle[action="move"] {
				background: transparent;
			}
		}
	}
}
</style>
