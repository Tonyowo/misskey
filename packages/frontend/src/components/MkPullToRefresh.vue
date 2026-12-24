<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	ref="rootEl"
	:class="isPulling ? $style.isPulling : null"
	@mousedown="moveStartByMouse"
	@touchstart.passive="moveStartByTouch"
	@touchmove.passive="moving"
	@touchend.passive="onPullRelease"
	@touchcancel.passive="cancelPull"
>
	<!-- 小数が含まれるとレンダリングが高頻度になりすぎパフォーマンスが悪化するためround -->
	<div v-if="isPulling" :class="$style.frame" :style="`--frame-min-height: ${Math.round(pullDistance / (PULL_BRAKE_BASE + (pullDistance / PULL_BRAKE_FACTOR)))}px;`">
		<div :class="$style.frameContent" role="status">
			<MkLoading v-if="isRefreshing" :class="$style.loader" :em="true"/>
			<i v-else class="ti ti-arrow-bar-to-down" :class="[$style.icon, { [$style.refresh]: isPulledEnough }]"></i>
			<div :class="$style.text">
				<template v-if="isPulledEnough">{{ i18n.ts.releaseToRefresh }}</template>
				<template v-else-if="isRefreshing">{{ i18n.ts.refreshing }}</template>
				<template v-else>{{ i18n.ts.pullDownToRefresh }}</template>
			</div>
		</div>
	</div>

	<slot></slot>
</div>
</template>

<script lang="ts" setup>
import { onMounted, onBeforeUnmount, onDeactivated, ref, useTemplateRef } from 'vue';
import { getScrollContainer } from '@@/js/scroll.js';
import { i18n } from '@/i18n.js';
import { isHorizontalSwipeSwiping } from '@/utility/touch.js';
import { toast } from '@/utility/feedback.js';
import { haptic } from '@/utility/haptic.js';

const SCROLL_STOP = 10;
const MAX_PULL_DISTANCE = 340;
const FIRE_THRESHOLD = 160;
const RELEASE_TRANSITION_DURATION = 200;
const PULL_BRAKE_BASE = 1.5;
const PULL_BRAKE_FACTOR = 170;

const isPulling = ref(false);
const isPulledEnough = ref(false);
const isRefreshing = ref(false);
const pullDistance = ref(0);

let startScreenY: number | null = null;

const rootEl = useTemplateRef('rootEl');
let scrollEl: HTMLElement | null = null;

const props = withDefaults(defineProps<{
	refresher: () => Promise<void>;
}>(), {
	refresher: () => Promise.resolve(),
});

const emit = defineEmits<{
	(ev: 'refresh'): void;
}>();

// When at the top of the page, disable vertical overscroll so passive touch listeners can take over.
function lockDownScroll() {
	if (scrollEl == null) return;
	scrollEl.style.touchAction = 'pan-x pan-down pinch-zoom';
	scrollEl.style.overscrollBehavior = 'auto none';
}

function unlockDownScroll() {
	if (scrollEl == null) return;
	scrollEl.style.touchAction = 'auto';
	scrollEl.style.overscrollBehavior = 'auto contain';
}

let startX = 0;
let notified = false;
let animation = 0;
let generation = 0;

function begin(x: number, y: number) {
	if (isRefreshing.value || !scrollEl || scrollEl.scrollTop > 0) return;
	cancelPull();
	startScreenY = y;
	startX = x;
	notified = false;
}

function moveStartByMouse(event: MouseEvent) {
	if (event.button !== 1) return;
	begin(event.clientX, event.clientY);
	if (startScreenY == null) return;
	event.preventDefault();
	window.addEventListener('mousemove', moving, { passive: true });
	window.addEventListener('mouseup', onPullRelease, { once: true });
}

function moveStartByTouch(event: TouchEvent) {
	if (event.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1) return cancelPull();
	const x = event.touches[0].clientX;
	if (x < 24 || x > window.innerWidth - 24 || window.getSelection()?.isCollapsed === false) return cancelPull();
	if ((event.target as Element).closest('input, textarea, select, video, audio, [contenteditable="true"], [role="slider"], [data-no-swipe]')) return cancelPull();
	begin(event.touches[0].clientX, event.touches[0].clientY);
}

function moving(event: MouseEvent | TouchEvent) {
	if (startScreenY == null) return;
	const point = 'touches' in event ? event.touches[0] : event;
	if (!point || ('touches' in event && event.touches.length !== 1) || isHorizontalSwipeSwiping.value ||
		(scrollEl?.scrollTop ?? 0) > SCROLL_STOP + pullDistance.value) return cancelPull();

	const dy = point.clientY - startScreenY;
	const dx = Math.abs(point.clientX - startX);
	if (!isPulling.value && Math.max(dx, Math.abs(dy)) < 12) return;
	if (dy <= dx || dy <= 0) return cancelPull();
	isPulling.value = true;
	pullDistance.value = Math.min(dy, MAX_PULL_DISTANCE);
	const enough = pullDistance.value >= FIRE_THRESHOLD;
	if (enough && !notified) {
		notified = true;
		haptic();
	}
	isPulledEnough.value = enough;
}

function animateTo(to: number, done: () => void) {
	const from = pullDistance.value;
	const start = performance.now();
	const step = (now: number) => {
		const progress = Math.min(1, Math.max(0, now - start) / RELEASE_TRANSITION_DURATION);
		pullDistance.value = to + (from - to) * (1 - progress) ** 2;
		if (progress < 1) animation = window.requestAnimationFrame(step);
		else done();
	};
	if (from === to || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
		pullDistance.value = to;
		done();
	} else {
		animation = window.requestAnimationFrame(step);
	}
}

function stopTracking() {
	startScreenY = null;
	window.removeEventListener('mousemove', moving);
	window.removeEventListener('mouseup', onPullRelease);
}

function cancelPull() {
	if (isRefreshing.value) return;
	stopTracking();
	window.cancelAnimationFrame(animation);
	isPulling.value = isPulledEnough.value = false;
	pullDistance.value = 0;
}

function finish() {
	isPulling.value = isRefreshing.value = false;
}

function onPullRelease() {
	if (startScreenY == null) return;
	stopTracking();
	if (!isPulledEnough.value) return animateTo(0, finish);
	if (!window.navigator.onLine) {
		toast(i18n.ts._communityRecovery.offline);
		return animateTo(0, finish);
	}
	isPulledEnough.value = false;
	isRefreshing.value = true;
	const current = generation;
	animateTo(FIRE_THRESHOLD, async () => {
		if (current !== generation) return;
		try {
			emit('refresh');
			await props.refresher();
		} catch (err) {
			// The timeline owns the retry UI.
			console.warn('Pull to refresh failed', err);
		} finally {
			if (current === generation) animateTo(0, finish);
		}
	});
}

let locked: boolean | undefined;

function syncScrollLock() {
	if (!scrollEl) return;
	const atTop = scrollEl.scrollTop <= 0;
	if (atTop === locked) return;
	locked = atTop;
	if (atTop) lockDownScroll();
	else unlockDownScroll();
}

function reset() {
	generation++;
	isRefreshing.value = false;
	cancelPull();
}

onMounted(() => {
	if (rootEl.value == null) return;
	scrollEl = getScrollContainer(rootEl.value);
	syncScrollLock();
	scrollEl?.addEventListener('scroll', syncScrollLock, { passive: true });
});

onDeactivated(reset);
onBeforeUnmount(() => {
	reset();
	scrollEl?.removeEventListener('scroll', syncScrollLock);
	unlockDownScroll();
});
</script>

<style lang="scss" module>
.isPulling {
	will-change: contents;
}

.frame {
	position: relative;
	overflow: clip;

	width: 100%;
	min-height: var(--frame-min-height, 0px);

	mask-image: linear-gradient(90deg, #000 0%, #000 80%, transparent);
	-webkit-mask-image: -webkit-linear-gradient(90deg, #000 0%, #000 80%, transparent);

	pointer-events: none;
}

.frameContent {
	position: absolute;
	bottom: 0;
	width: 100%;
	margin: 10px 0;
	display: flex;
	justify-content: center;
	align-items: center;
	gap: 8px;
	min-height: 44px;
	color: var(--MI_THEME-accent);

	> .icon, > .loader {
		font-size: 18px;
	}

	> .icon {
		@media (prefers-reduced-motion: no-preference) {
			transition: transform .2s;
		}

		&.refresh {
			transform: rotate(180deg);
		}
	}

	> .text {
		font-size: 13px;
		font-weight: 500;
	}
}
</style>
