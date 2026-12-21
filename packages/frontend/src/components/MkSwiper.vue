<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	ref="rootEl"
	:class="[$style.transitionRoot, { [$style.enableAnimation]: shouldAnimate }]"
	@touchstart.passive="touchStart"
	@touchmove.passive="touchMove"
	@touchend.passive="touchEnd"
	@touchcancel.passive="resetSwipe"
>
	<Transition
		:class="[$style.transitionChildren, { [$style.swiping]: isSwipingForClass }]"
		:enterActiveClass="$style.swipeAnimation_enterActive"
		:leaveActiveClass="$style.swipeAnimation_leaveActive"
		:enterFromClass="transitionName === 'swipeAnimationLeft' ? $style.swipeAnimationLeft_enterFrom : $style.swipeAnimationRight_enterFrom"
		:leaveToClass="transitionName === 'swipeAnimationLeft' ? $style.swipeAnimationLeft_leaveTo : $style.swipeAnimationRight_leaveTo"
		:style="`--swipe: ${pullDistance}px;`"
	>
		<div :key="tabModel">
			<slot></slot>
		</div>
	</Transition>
</div>
</template>
<script lang="ts" setup>
import { ref, useTemplateRef, computed, onBeforeUnmount, onDeactivated, watch } from 'vue';
import type { Tab } from '@/components/global/MkPageHeader.tabs.vue';
import { isHorizontalSwipeSwiping as isSwiping } from '@/utility/touch.js';
import { prefer } from '@/preferences.js';

const rootEl = useTemplateRef('rootEl');

const tabModel = defineModel<string>('tab');

const props = defineProps<{
	tabs: Tab[];
}>();

const emit = defineEmits<{
	(ev: 'swiped', newKey: string, direction: 'left' | 'right'): void;
}>();

const shouldAnimate = computed(() => prefer.r.animation.value);
const currentTabIndex = computed(() => props.tabs.findIndex(tab => tab.key === tabModel.value));
const pullDistance = ref(0);
const isSwipingForClass = ref(false);
const EDGE = 24;
let start: Touch | undefined;

function resetSwipe() {
	start = undefined;
	if (isSwipingForClass.value) isSwiping.value = false;
	isSwipingForClass.value = false;
	pullDistance.value = 0;
}

onBeforeUnmount(resetSwipe);
onDeactivated(resetSwipe);

function touchStart(event: TouchEvent) {
	resetSwipe();
	if (!prefer.r.enableHorizontalSwipe.value || event.touches.length !== 1 || currentTabIndex.value < 0) return;
	const point = event.touches[0];
	// Let the browser own edge navigation and zoomed-page panning.
	if (point.clientX < EDGE || point.clientX > window.innerWidth - EDGE || (window.visualViewport?.scale ?? 1) > 1) return;
	if (event.target === rootEl.value || hasSomethingToDoWithXSwipe(event.target as HTMLElement)) return;
	start = point;
}

function neighbour(dx: number) {
	const tab = props.tabs[currentTabIndex.value + (dx > 0 ? -1 : 1)];
	return tab && !tab.onClick ? tab : null;
}

function touchMove(event: TouchEvent) {
	if (!start) return;
	if (event.touches.length !== 1) return resetSwipe();
	const dx = event.touches[0].clientX - start.clientX;
	const dy = event.touches[0].clientY - start.clientY;
	if (!isSwipingForClass.value) {
		if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
		if (Math.abs(dx) < Math.abs(dy) * 1.4 || !neighbour(dx)) return resetSwipe();
		isSwiping.value = true;
		isSwipingForClass.value = true;
	}
	pullDistance.value = neighbour(dx) ? Math.max(-120, Math.min(120, dx)) : 0;
}

function touchEnd(event: TouchEvent) {
	if (!start || !isSwipingForClass.value || event.touches.length || !prefer.r.enableHorizontalSwipe.value) return resetSwipe();
	const dx = event.changedTouches[0].clientX - start.clientX;
	const dy = event.changedTouches[0].clientY - start.clientY;
	const tab = neighbour(dx);
	resetSwipe();
	if (!tab || Math.abs(dx) < Math.min(70, window.innerWidth * 0.18) || Math.abs(dx) < Math.abs(dy) * 1.4) return;
	tabModel.value = tab.key;
	emit('swiped', tab.key, dx > 0 ? 'right' : 'left');
}

function hasSomethingToDoWithXSwipe(el: HTMLElement) {
	if (el.matches('input, textarea, select, video, audio, [role="slider"], [data-no-swipe]')) return true;
	if (el.isContentEditable) return true;

	const style = window.getComputedStyle(el);
	if (['absolute', 'fixed', 'sticky'].includes(style.position)) return true;
	if (['scroll', 'auto'].includes(style.overflowX) && el.scrollWidth > el.clientWidth) return true;
	if (style.touchAction === 'pan-x') return true;

	if (el.parentElement && el.parentElement !== rootEl.value) {
		return hasSomethingToDoWithXSwipe(el.parentElement);
	} else {
		return false;
	}
}

const transitionName = ref<'swipeAnimationLeft' | 'swipeAnimationRight' | undefined>(undefined);

watch(tabModel, (newTab, oldTab) => {
	resetSwipe();
	const newIndex = props.tabs.findIndex(tab => tab.key === newTab);
	const oldIndex = props.tabs.findIndex(tab => tab.key === oldTab);

	if (oldIndex >= 0 && newIndex >= 0 && oldIndex < newIndex) {
		transitionName.value = 'swipeAnimationLeft';
	} else {
		transitionName.value = 'swipeAnimationRight';
	}
});
</script>

<style lang="scss" module>
.transitionRoot {
	touch-action: pan-y pinch-zoom;
	display: grid;
	grid-template-columns: 100%;
	overflow: clip;
}

.transitionChildren {
	grid-area: 1 / 1 / 2 / 2;
	transform: translateX(var(--swipe));
}

.enableAnimation .transitionChildren:not(.swiping) {
	transition: transform .18s ease-out;
}

.enableAnimation .transitionChildren {
	&.swipeAnimation_enterActive,
	&.swipeAnimation_leaveActive {
		transition: transform .24s cubic-bezier(.22, .61, .36, 1);
	}

	&.swipeAnimationRight_leaveTo,
	&.swipeAnimationLeft_enterFrom {
		transform: translateX(calc(100% + 24px));
	}

	&.swipeAnimationRight_enterFrom,
	&.swipeAnimationLeft_leaveTo {
		transform: translateX(calc(-100% - 24px));
	}
}
</style>
