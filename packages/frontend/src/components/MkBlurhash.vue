<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<canvas
	v-show="show"
	ref="canvas"
	:width="canvasWidth"
	:height="canvasHeight"
	draggable="false"
	tabindex="-1"
	style="-webkit-user-drag: none;"
></canvas>
</template>

<script lang="ts">
import DrawBlurhash from '@/workers/draw-blurhash?worker';
import TestWebGL2 from '@/workers/test-webgl2?worker';
import { WorkerMultiDispatch } from '@@/js/worker-multi-dispatch.js';

// テスト環境で Web Worker インスタンスは作成できない
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error
const isTest = (import.meta.env.MODE === 'test' || window.isPlaywright);

const pending = new Map<string, (bitmap: ImageBitmap) => void>();

async function createRenderer() {
	if (!isTest) {
		try {
			const supported = await new Promise<boolean>(resolve => {
				const probe = new TestWebGL2();
				const finish = (result: boolean) => {
					window.clearTimeout(timer);
					probe.terminate();
					resolve(result);
				};
				const timer = window.setTimeout(() => finish(false), 3000);
				probe.onmessage = event => finish(event.data.result);
				probe.onerror = () => finish(false);
			});
			if (supported) {
				const workers = new WorkerMultiDispatch(
					() => new DrawBlurhash(),
					Math.max(1, Math.min((navigator.hardwareConcurrency || 2) - 1, 4)),
				);
				workers.addListener(({ data }: MessageEvent) => {
					try {
						pending.get(data.id)?.(data.bitmap);
					} finally {
						pending.delete(data.id);
						data.bitmap.close();
					}
				});
				return workers;
			}
		} catch {
			// Workers are unavailable in some embedded browsers.
		}
	}
	const fallback = window.document.createElement('canvas');
	fallback.width = fallback.height = 64;
	return fallback;
}

let renderer: ReturnType<typeof createRenderer> | undefined;

</script>

<script lang="ts" setup>
import { watch, ref, useTemplateRef } from 'vue';
import { genId } from '@/utility/id.js';
import { extractAvgColorFromBlurhash } from '@@/js/extract-avg-color-from-blurhash.js';

const props = withDefaults(defineProps<{
	blurhash: string | null;
	onlyAvgColor?: boolean;
	width?: number;
	height?: number;
	// v-showが何故か動作しないため
	show?: boolean;
}>(), {
	onlyAvgColor: false,
	width: 64,
	height: 64,
	show: true,
});

const canvas = useTemplateRef('canvas');
const canvasWidth = ref(64);
const canvasHeight = ref(64);

watch([() => props.width, () => props.height, canvas], () => {
	const ratio = props.width / props.height;
	if (!Number.isFinite(ratio) || ratio <= 0) {
		canvasWidth.value = 64;
		canvasHeight.value = 64;
	} else if (ratio > 1) {
		canvasWidth.value = Math.round(64 * ratio);
		canvasHeight.value = 64;
	} else {
		canvasWidth.value = 64;
		canvasHeight.value = Math.round(64 / ratio);
	}
}, {
	immediate: true,
});

function drawImage(bitmap: CanvasImageSource) {
	if (!canvas.value) return;
	const ctx = canvas.value.getContext('2d');
	if (!ctx) return;
	ctx.drawImage(bitmap, 0, 0, canvasWidth.value, canvasHeight.value);
}

function drawAvg() {
	if (!canvas.value) return;

	const color = (props.blurhash != null && extractAvgColorFromBlurhash(props.blurhash)) || '#888';

	const ctx = canvas.value.getContext('2d');
	if (!ctx) return;

	// avgColorでお茶をにごす
	ctx.beginPath();
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, canvasWidth.value, canvasHeight.value);
}

// Only decode a visible placeholder. Ignore late worker replies after image
// load, source replacement or unmount, and release the transferred bitmap.
watch([canvas, canvasWidth, canvasHeight, () => props.blurhash, () => props.show, () => props.onlyAvgColor], async (_, __, cleanup) => {
	if (!canvas.value || !props.show) return;
	const hash = props.blurhash;
	if (isTest && hash == null) return;
	drawAvg();
	if (hash == null || props.onlyAvgColor) return;

	const id = genId();
	let cancelled = false;
	cleanup(() => {
		cancelled = true;
		pending.delete(id);
	});

	const work = await (renderer ??= createRenderer());
	if (cancelled) return;
	if (work instanceof WorkerMultiDispatch) {
		pending.set(id, drawImage);
		work.postMessage({ id, hash });
	} else {
		try {
			const { render } = await import('buraha');
			if (cancelled) return;
			render(hash, work);
			drawImage(work);
		} catch (error) {
			console.error('Error occurred during drawing blurhash', error);
		}
	}
}, { flush: 'post' });
</script>
