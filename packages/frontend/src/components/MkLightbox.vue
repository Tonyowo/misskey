<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<!-- durationは子Itemコンポーネントがフェードイン/アウトするdurationと合わせる -->
<Transition
	:enterActiveClass="prefer.s.animation ? $style.transition_root_enterActive : ''"
	:leaveActiveClass="prefer.s.animation ? $style.transition_root_leaveActive : ''"
	:enterFromClass="prefer.s.animation ? $style.transition_root_enterFrom : ''"
	:leaveToClass="prefer.s.animation ? $style.transition_root_leaveTo : ''"
	:duration="{ enter: prefer.s.animation ? openAnimDuration : 0, leave: prefer.s.animation ? closeAnimDuration : 0 }"
	appear
	@afterLeave="onAfterLeave"
>
	<!-- v-ifを使うとfalseになったとき(transitionが行われている間)子コンポーネントの更新が停止するのか子コンポーネントがアニメーションされなくなる -->
	<div v-show="showing" ref="rootEl" v-hotkey="keymap" tabindex="-1" role="dialog" aria-modal="true" :aria-label="i18n.ts.preview + ' ' + (currentIndex + 1) + ' / ' + contents.length" :class="$style.root" :style="{ zIndex }" @keydown="jumpToBoundary" @keydown.esc.stop.prevent="close">
		<div :class="[$style.bg, { [$style.visual]: contents[currentIndex]?.type !== 'audio' }]" class="_modalBg"></div>
		<div ref="mainEl" :class="$style.main">
			<div
				ref="itemsEl"
				:class="[$style.items, { [$style.itemsTransition]: enableSlideTransition }]"
				:style="{ translate: `${contentsOffset}px 0` }"
				@transitionend.self="onSlideTransitionFinished"
				@transitioncancel.self="onSlideTransitionFinished"
			>
				<div v-for="(content, i) in contents" :key="content.id" ref="itemEl" :inert="i !== currentIndex" :aria-hidden="i !== currentIndex" :class="$style.item">
					<XItem
						:ref="(comp) => { items.set(i, comp as InstanceType<typeof XItem>); }"
						v-model:pixelatedZoom="pixelatedZoom"
						:content="content"
						:controlsTarget="controlsEl"
						:position="i + 1"
						:total="contents.length"
						:user="user"
						:initiallyRevealed="props.initiallyRevealedContentIds?.includes(content.id) ?? false"
						:activated="activatedIndexes.has(i)"
						:current="i === currentIndex && showing"
						:viewportWidth="screenWidth"
						:viewportHeight="screenHeight"
						@close="onItemClose"
						@horizontalSwipe="onHorizontalSwipe"
						@prev="onPrev"
						@next="onNext"
						@cancelHorizontalSwipe="onCancelHorizontalSwipe"
					/>
				</div>
			</div>
			<!-- Keep the active controls inside the dialog, outside the sliding track. -->
			<div ref="controlsEl"></div>

			<button v-if="contents[currentIndex]?.type !== 'image' && !isTouchUsing && currentIndex > 0" class="_button" :aria-label="i18n.ts._communityViewing.previous" :class="[$style.prevButton]" @click="onPrev"><div :class="$style.buttonIcon"><i class="ti ti-arrow-left"></i></div></button>
			<button v-if="contents[currentIndex]?.type !== 'image' && !isTouchUsing && currentIndex < contents.length - 1" class="_button" :aria-label="i18n.ts._communityViewing.next" :class="[$style.nextButton]" @click="onNext"><div :class="$style.buttonIcon"><i class="ti ti-arrow-right"></i></div></button>
		</div>
	</div>
</Transition>
</template>

<script lang="ts" setup>
import { ref, watch, nextTick, onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import * as Misskey from 'misskey-js';
import XItem from './MkLightbox.item.vue';
import type { Content } from './MkLightbox.item.vue';
import type { Keymap } from '@/utility/hotkey.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { isTouchUsing } from '@/utility/touch.js';
import { focusTrap } from '@/utility/focus-trap.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{
	defaultIndex?: number;
	contents: Content[];
	initiallyRevealedContentIds?: string[];
	returnFocusTo?: HTMLElement | null;
	user?: Misskey.entities.User | null; // DriveFileのuserはnullになることがある。その場合に使用する所有者情報
}>(), {
});

const emit = defineEmits<{
	(ev: 'closed'): void;
}>();

const returnFocusTo = props.returnFocusTo ?? (window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null);
const rootEl = useTemplateRef('rootEl');
const controlsEl = useTemplateRef('controlsEl');
const activatedIndexes = ref(new Set<number>());
const items = new Map<number, InstanceType<typeof XItem> | null>();
const currentIndex = ref(props.defaultIndex ?? 0);

const pixelatedZoom = ref(false);

watch(currentIndex, (newIndex, oldIndex) => {
	activatedIndexes.value.add(newIndex);

	nextTick(() => {
		if (oldIndex != null) rootEl.value?.focus({ preventScroll: true });
		if (oldIndex != null && items.has(oldIndex)) {
			items.get(oldIndex)?.onDeactive();
		}
		if (items.has(newIndex)) {
			items.get(newIndex)?.onActive();
		}
	});
}, { immediate: true });

watch(currentIndex, (newIndex) => {
	for (let i = 0; i < props.contents.length; i++) {
		const content = props.contents[i];
		if (content.sourceElement != null) {
			content.sourceElement.style.visibility = i === newIndex ? 'hidden' : '';
		}
	}
}, { immediate: false });

const openAnimDuration = 200;
const closeAnimDuration = 200;
const slideAnimDuration = 300;
const zIndex = os.claimZIndex('high');
const showing = ref(true);
const screenHeight = ref(window.innerHeight);
const screenWidth = ref(window.innerWidth);
const contentsOffset = ref(currentIndex.value * -window.innerWidth);
const enableSlideTransition = ref(false);
let currentScrollLeft = contentsOffset.value;

function onResize() {
	screenWidth.value = window.innerWidth;
	screenHeight.value = window.innerHeight;
	scrollToCurrentIndex(false);
}

window.addEventListener('resize', onResize, { passive: true });

function onHorizontalSwipe(offset: number) {
	if (currentIndex.value === 0 && offset > 0) { // これ以上戻れない
		contentsOffset.value = currentScrollLeft + (offset / 3);
	} else if (currentIndex.value === props.contents.length - 1 && offset < 0) { // これ以上進めない
		contentsOffset.value = currentScrollLeft + (offset / 3);
	} else {
		contentsOffset.value = currentScrollLeft + offset;
	}
}

function scrollToCurrentIndex(withAnimation = true) {
	const targetOffset = currentIndex.value * -screenWidth.value;
	currentScrollLeft = targetOffset;

	if (!prefer.s.animation || !withAnimation || contentsOffset.value === targetOffset) {
		enableSlideTransition.value = false;
		contentsOffset.value = targetOffset;
		return;
	}

	enableSlideTransition.value = true;
	contentsOffset.value = targetOffset;
}

/** ギャラリーそのものを閉じるための内部処理（閉じる処理を書く場合は `close` か、item内では `closeThis` を使う） */
function closeGallery() {
	if (!showing.value) return;
	showing.value = false;
	if (window.location.hash === '#pswp') {
		window.history.back();
	}
}

function close() {
	if (!showing.value) return;
	const item = items.get(currentIndex.value);
	if (item != null) {
		item.closeThis();
	} else {
		closeGallery();
	}
}

function onSlideTransitionFinished(ev: TransitionEvent) {
	if (ev.propertyName !== 'translate') return;
	// A second navigation cancels the old transition and starts another on the same track.
	if (ev.type === 'transitioncancel' && ev.target instanceof HTMLElement &&
		ev.target.getAnimations().some(animation => 'transitionProperty' in animation && animation.transitionProperty === 'translate')) return;
	enableSlideTransition.value = false;
}

function onCancelHorizontalSwipe() {
	scrollToCurrentIndex();
}

function onNext() {
	if (enableSlideTransition.value && currentIndex.value === props.contents.length - 1) return;
	if (currentIndex.value < props.contents.length - 1) {
		currentIndex.value++;
	}
	scrollToCurrentIndex();
}

function onPrev() {
	if (enableSlideTransition.value && currentIndex.value === 0) return;
	if (currentIndex.value > 0) {
		currentIndex.value--;
	}
	scrollToCurrentIndex();
}

function onItemClose() {
	closeGallery();
}

function onAfterLeave() {
	for (const content of props.contents) {
		if (content.sourceElement != null) {
			content.sourceElement.style.visibility = '';
		}
	}
	if (returnFocusTo?.isConnected) returnFocusTo.focus({ preventScroll: true });
	emit('closed');
}

function onPopState() {
	if (showing.value) {
		close();
	}
}

let releaseFocusTrap: (() => void) | null = null;

onMounted(() => {
	watch([showing], ([showing]) => {
		if (showing === true) {
			if (rootEl.value != null) {
				const { release } = focusTrap(rootEl.value, { zIndex });

				releaseFocusTrap = release;
				rootEl.value.focus();
			}
		} else {
			releaseFocusTrap?.();
			releaseFocusTrap = null;
		}
	}, { immediate: true });

	window.history.pushState(null, '', '#pswp');
	window.addEventListener('popstate', onPopState);
});

function jumpToBoundary(event: KeyboardEvent) {
	if (event.key !== 'Home' && event.key !== 'End') return;
	// Let the long-image reader and player sliders keep their native key handling.
	if (event.target !== rootEl.value && !(event.target instanceof HTMLElement && controlsEl.value?.contains(event.target))) return;
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing || event.defaultPrevented) return;
	if (props.contents.length < 2 || props.contents[currentIndex.value]?.type !== 'image') return;
	event.preventDefault();
	currentIndex.value = event.key === 'Home' ? 0 : props.contents.length - 1;
	scrollToCurrentIndex(false);
}

const keymap = {
	'arrowleft': {
		allowRepeat: true,
		callback: () => onPrev(),
	},
	'arrowright': {
		allowRepeat: true,
		callback: () => onNext(),
	},
} as const satisfies Keymap;

onBeforeUnmount(() => {
	releaseFocusTrap?.();
	items.clear();
	window.removeEventListener('resize', onResize);
	window.removeEventListener('popstate', onPopState);
});

defineExpose({
	close,
});
</script>

<style lang="scss" module>
.transition_root_enterActive,
.transition_root_leaveActive {
	> .bg {
		transition: opacity v-bind("closeAnimDuration + 'ms'"); // 子Itemコンポーネントがフェードイン/アウトするdurationと合わせる
	}
}
.transition_root_enterFrom,
.transition_root_leaveTo {
	pointer-events: none;
	> .bg {
		opacity: 0;
	}
}

.root {
	position: fixed;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
}

.bg.visual {
	background: #101821;
	backdrop-filter: none;
}

.main {
	position: absolute;
	overflow: clip;
	width: 100%;
	height: 100%;
}

.items {
	position: absolute;
	display: flex;
	width: calc(v-bind("screenWidth + 'px'") * v-bind("contents.length"));
	height: 100dvh;
	overflow: clip;
	contain: strict;
}

.itemsTransition {
	pointer-events: none;
	transition: translate v-bind("slideAnimDuration + 'ms'") cubic-bezier(0.45, 0, 0.55, 1);
}

.item {
	width: 100dvw;
	height: 100dvh;
	overflow: clip;
	contain: strict;
	flex-shrink: 0;
}

.prevButton,
.nextButton {
	position: absolute;
	top: calc(50% - 32px);
	width: 64px;
	height: 64px;
	display: grid;
	place-items: center;
}
.prevButton {
	left: 0;
}
.nextButton {
	right: 0;
}

.main:has(.item:not([inert]) [data-reading-mode]) {
	.prevButton, .nextButton {
		top: calc(50% - 24px);
		width: 48px;
		height: 48px;
	}

	.prevButton {
		left: 8px;
	}

	.nextButton {
		right: 20px;
	}
}

.buttonIcon {
	width: 45px;
	height: 45px;
	display: grid;
	place-items: center;
	background-color: rgba(0, 0, 0, 0.3);
	border-radius: 100%;
	color: #fff;
}
</style>
