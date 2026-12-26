<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div :class="[$style.seekbar]">
		<MkMediaRange
			v-model="rangePercent"
			:label="i18n.ts._communityViewing.seekMedia"
			:buffer="bufferedDataRatio"
			:disabled="durationMs <= 0"
		/>
	</div>

	<div :class="[$style.controlsChild, $style.controlsLeft]">
		<button class="_button" :class="$style.controlButton" :aria-label="isPlaying ? i18n.ts._communityViewing.pauseMedia : i18n.ts._communityViewing.playMedia" @click="togglePlayPause">
			<i v-if="isPlaying" class="ti ti-player-pause"></i>
			<i v-else class="ti ti-player-play"></i>
		</button>

		<div :class="[$style.controlsChild, $style.controlsTime]">{{ hms(elapsedTimeMs) }} / {{ hms(durationMs) }}</div>
	</div>
	<div :class="[$style.controlsChild, $style.controlsCenter]">
	</div>
	<div :class="[$style.controlsChild, $style.controlsRight]">
		<button class="_button" :class="$style.controlButton" :aria-label="volume === 0 ? i18n.ts._communityViewing.unmuteMedia : i18n.ts._communityViewing.muteMedia" @click="toggleMute">
			<i v-if="volume === 0" class="ti ti-volume-3"></i>
			<i v-else class="ti ti-volume"></i>
		</button>
		<MkMediaRange v-model="volume" :label="i18n.ts.volume"/>
		<button class="_button" :class="$style.controlButton" :aria-label="i18n.ts.settings" @click="showMenu">
			<i class="ti ti-settings"></i>
		</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref, shallowRef, inject, computed, watch, onBeforeUnmount } from 'vue';
import type { MenuItem } from '@/types/menu.js';
import { DI } from '@/di.js';
import { hms } from '@/filters/hms.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import hasAudio from '@/utility/media-has-audio.js';
import MkMediaRange from '@/components/MkMediaRange.vue';

const props = withDefaults(defineProps<{
	/** 音量をメディア要素に適用しない（ビジュアライザー用） */
	externalVolumeControl?: boolean;
	current?: boolean;
}>(), {
	externalVolumeControl: false,
	current: true,
});

const volume = defineModel<number>('volume', { required: true });

const mediaEl = inject(DI.mkLightboxItemMediaEl, shallowRef<HTMLVideoElement | HTMLAudioElement | null>(null));
const isVideo = computed(() => mediaEl.value instanceof HTMLVideoElement);

// Menu
const menuShowing = ref(false);

function showMenu(ev: PointerEvent) {
	const menu: MenuItem[] = [
		// TODO: 再生キューに追加
		{
			type: 'switch',
			text: i18n.ts._mediaControls.loop,
			icon: 'ti ti-repeat',
			ref: loop,
		},
		{
			type: 'radio',
			text: i18n.ts._mediaControls.playbackRate,
			icon: 'ti ti-clock-play',
			ref: speed,
			options: [{
				label: '0.25x',
				value: 0.25,
			}, {
				label: '0.5x',
				value: 0.5,
			}, {
				label: '0.75x',
				value: 0.75,
			}, {
				label: '1.0x',
				value: 1,
			}, {
				label: '1.25x',
				value: 1.25,
			}, {
				label: '1.5x',
				value: 1.5,
			}, {
				label: '2.0x',
				value: 2,
			}],
		},
		...(window.document.pictureInPictureEnabled && isVideo.value ? [{
			text: i18n.ts._mediaControls.pip,
			icon: 'ti ti-picture-in-picture',
			action: togglePictureInPicture,
		}] : []),
	];

	menuShowing.value = true;
	os.popupMenu(menu, ev.currentTarget ?? ev.target, {
		align: 'right',
		onClosing: () => {
			menuShowing.value = false;
		},
	});
}

// MediaControl: Common State
const isReady = ref(false);
const isPlaying = ref(false); // ユーザーが再生中であることを期待する状態か
const isActuallyPlaying = ref(false); // 実際に再生中か (バッファリング等で一時停止している場合は false)
const elapsedTimeMs = ref(0);
const durationMs = ref(0);
const rangePercent = computed({
	get: () => {
		return durationMs.value > 0 ? Math.min(1, elapsedTimeMs.value / durationMs.value) : 0;
	},
	set: (to) => {
		if (mediaEl.value == null || durationMs.value <= 0) return;
		mediaEl.value.currentTime = to * durationMs.value / 1000;
	},
});
const speed = ref(1);
const loop = ref(false); // TODO: ドライブファイルのフラグに置き換える
const bufferedEnd = ref(0);
const bufferedDataRatio = computed(() => {
	if (durationMs.value === 0) return 0;
	return bufferedEnd.value / (durationMs.value / 1000);
});

// state の更新はすべてメディア要素のイベント側に任せる
function togglePlayPause() {
	const el = mediaEl.value;
	if (!props.current || el == null) return;

	// play() can begin loading on demand, and pause() can cancel pending playback.
	if (!el.paused) {
		el.pause();
	} else {
		// 自動再生のブロック等で reject しうるが、再生ボタンが出たままになるだけなので握りつぶす
		el.play().catch(err => {
			if (_DEV_) console.warn('Failed to play media:', err);
		});
	}
}

function togglePictureInPicture() {
	// ブラウザ側で許可されていない場合等にrejectしうるが、表示が変わらないだけなので握りつぶす
	if (window.document.pictureInPictureElement) {
		window.document.exitPictureInPicture().catch(err => {
			if (_DEV_) console.warn('Failed to exit picture-in-picture:', err);
		});
	} else if (isVideo.value) {
		(mediaEl.value as HTMLVideoElement).requestPictureInPicture().catch(err => {
			if (_DEV_) console.warn('Failed to enter picture-in-picture:', err);
		});
	}
}

let previousVolume = .25;

function toggleMute() {
	if (volume.value === 0) {
		volume.value = previousVolume;
	} else {
		volume.value = 0;
	}
}

let abortController: AbortController | null = null;
let loopObserver: MutationObserver | null = null;

// currentTime だけは進捗を通知するイベントが timeupdate しかなく、
// これは 4Hz 程度でしか発火しないためシークバーがカクつく。
// そのため再生中に限り requestAnimationFrame で補間する
let elapsedTickFrameId: number | null = null;

function syncElapsedTime() {
	if (mediaEl.value == null) return;
	elapsedTimeMs.value = mediaEl.value.currentTime * 1000;
}

function elapsedTick() {
	syncElapsedTime();
	elapsedTickFrameId = window.requestAnimationFrame(elapsedTick);
}

function startElapsedTick() {
	if (elapsedTickFrameId != null) return;
	elapsedTickFrameId = window.requestAnimationFrame(elapsedTick);
}

function stopElapsedTick() {
	if (elapsedTickFrameId == null) return;
	window.cancelAnimationFrame(elapsedTickFrameId);
	elapsedTickFrameId = null;
}

function syncDuration() {
	const duration = mediaEl.value?.duration;
	// メタデータ読み込み前は NaN、ライブストリームでは Infinity になりうる
	durationMs.value = duration != null && Number.isFinite(duration) ? duration * 1000 : 0;
}

function syncBuffered() {
	const buffered = mediaEl.value?.buffered;
	if (buffered == null || buffered.length === 0) {
		bufferedEnd.value = 0;
		return;
	}

	// シークすると読み込み済みの範囲が複数に分かれるため、最も先まで到達している位置を採用する
	let end = 0;
	for (let i = 0; i < buffered.length; i++) {
		if (buffered.end(i) > end) end = buffered.end(i);
	}
	bufferedEnd.value = end;
}

function syncReady() {
	const el = mediaEl.value;
	isReady.value = el != null && el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
}

function init() {
	const el: HTMLMediaElement | null = mediaEl.value;
	if (el == null) return;

	abortController = new AbortController();
	const signal = abortController.signal;

	const on = (type: keyof HTMLMediaElementEventMap, listener: () => void) => {
		el.addEventListener(type, listener, { signal });
	};

	on('play', () => {
		if (!props.current) {
			el.pause();
			return;
		}
		isPlaying.value = true;
	});

	on('playing', () => {
		if (!props.current || el.paused) return;
		syncReady();
		isActuallyPlaying.value = true;
		startElapsedTick();
	});

	on('waiting', () => {
		isActuallyPlaying.value = false;
		stopElapsedTick();
	});

	on('pause', () => {
		isPlaying.value = false;
		isActuallyPlaying.value = false;
		stopElapsedTick();
	});

	on('ended', () => {
		isPlaying.value = false;
		isActuallyPlaying.value = false;
		stopElapsedTick();
		syncElapsedTime();
	});

	on('timeupdate', syncElapsedTime);
	on('seeking', syncElapsedTime);
	on('seeked', () => {
		syncElapsedTime();
		syncBuffered();
	});

	on('durationchange', syncDuration);
	on('loadstart', syncReady);
	on('canplay', syncReady);
	on('canplaythrough', syncReady);
	on('loadedmetadata', () => {
		syncDuration();
		syncBuffered();
		syncReady();
	});
	on('progress', syncBuffered);
	on('emptied', () => {
		isReady.value = false;
		isPlaying.value = false;
		isActuallyPlaying.value = false;
		stopElapsedTick();
		syncDuration();
		syncBuffered();
		syncElapsedTime();
	});

	// ネイティブUIやブラウザのコンテキストメニューから変更されうるもの
	// (externalVolumeControl時は要素の音量を100%に固定しているので、取り込むと表示が壊れる)
	if (!props.externalVolumeControl) {
		on('volumechange', () => {
			const to = el.muted ? 0 : el.volume;
			if (volume.value !== to) volume.value = to;
		});
	}

	on('ratechange', () => {
		if (speed.value !== el.playbackRate) speed.value = el.playbackRate;
	});

	// loop には変更イベントが無いが、属性の変化を監視すればネイティブUI経由の変更も拾える
	let detectLoop = isVideo.value && !el.loop;
	loopObserver = new MutationObserver(() => {
		detectLoop = false;
		if (loop.value !== el.loop) loop.value = el.loop;
	});
	loopObserver.observe(el, { attributes: true, attributeFilter: ['loop'] });

	// 現在の要素の状態を state に取り込む
	// (コントロール表示前に再生が始まっている場合等)
	syncReady();
	syncDuration();
	syncBuffered();
	syncElapsedTime();
	loop.value = el.loop;
	speed.value = el.playbackRate;
	isPlaying.value = !el.paused;
	isActuallyPlaying.value = isPlaying.value && isReady.value;
	if (isActuallyPlaying.value) startElapsedTick();

	if (!props.externalVolumeControl) {
		el.volume = volume.value;
		el.muted = volume.value === 0;
	}

	// 音声トラックを持たない動画はGIFのように扱う
	if (detectLoop) {
		const checkTracks = () => {
			const audio = detectLoop ? hasAudio(el) : true;
			if (audio === undefined) return;
			el.removeEventListener('timeupdate', checkTracks);
			detectLoop = false;
			if (!audio) el.loop = true;
		};
		const startCheck = () => {
			checkTracks();
			if (detectLoop) on('timeupdate', checkTracks);
		};
		if (isActuallyPlaying.value) startCheck();
		else el.addEventListener('playing', startCheck, { once: true, signal });
	}
}

function teardown() {
	abortController?.abort();
	abortController = null;
	loopObserver?.disconnect();
	loopObserver = null;
	stopElapsedTick();
	isReady.value = false;
	// メディア要素を差し替えた場合、古い要素のイベントはもう届かないのでここで戻しておく
	// (isPlaying / loop / speed 等は init() が新しい要素から取り込み直す)
	isActuallyPlaying.value = false;
	isPlaying.value = false;
}

watch(volume, (to, from) => {
	if (to === 0 && from > 0) previousVolume = from;
	if (props.externalVolumeControl) return; // 適用は音量を受け取った側 (Web Audio経路) が行う
	if (mediaEl.value == null) return;
	mediaEl.value.volume = to;
	mediaEl.value.muted = to === 0;
});

watch(speed, (to) => {
	if (mediaEl.value == null) return;
	mediaEl.value.playbackRate = to;
});

watch(loop, (to) => {
	if (mediaEl.value == null) return;
	mediaEl.value.loop = to;
});

watch(mediaEl, () => {
	teardown();
	init();
}, { immediate: true });

onBeforeUnmount(teardown);

defineExpose({
	isPlaying,
	isReady,
	isActuallyPlaying,
});
</script>

<style lang="scss" module>
.root {
	display: grid;
	grid-template-areas:
		"seekbar seekbar seekbar"
		"left center right";
	grid-template-columns: auto 1fr minmax(96px, auto);
	align-items: center;
	gap: 2px 4px;
	width: 100%;
}

.controlsChild {
	display: flex;
	align-items: center;
	gap: 4px;
}

.controlsLeft {
	grid-area: left;
}

.controlsRight {
	grid-area: right;
	> div { min-width: 0; width: clamp(44px, 20vw, 126px); }
}

.controlsCenter {
	grid-area: center;
	justify-content: center;
}

.controlButton {
	flex: none;
	width: 44px;
	height: 44px;
	font-size: 18px;
	border-radius: 4px;

	&:disabled {
		opacity: 0.7;
		cursor: not-allowed;
	}

	&:hover {
		background-color: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-accent);
		outline-offset: -2px;
	}
}

.controlsTime {
	font-size: 12px;
	font-variant-numeric: tabular-nums;
}

.seekbar {
	grid-area: seekbar;
}
</style>
