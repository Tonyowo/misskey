<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-show="!paused">
	<Transition
		:enterActiveClass="prefer.s.animation ? $style.transition_toast_enterActive : ''"
		:leaveActiveClass="prefer.s.animation ? $style.transition_toast_leaveActive : ''"
		:enterFromClass="prefer.s.animation ? $style.transition_toast_enterFrom : ''"
		:leaveToClass="prefer.s.animation ? $style.transition_toast_leaveTo : ''"
		appear @afterLeave="emit('closed', toastId)"
	>
		<div v-if="showing" class="_acrylic" :class="$style.root" :style="{ zIndex, top }">
			<div role="status" :class="$style.message">{{ message }}</div>
			<button v-if="action" ref="actionButton" type="button" class="_textButton" :class="$style.action" @mouseenter="pause" @mouseleave="start" @focus="pause" @blur="start" @click="run">{{ action.label }}</button>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';

const props = defineProps<{
	toastId: number;
	paused: boolean;
	message: string;
	action?: { label: string; run: () => void };
}>();

const emit = defineEmits<{
	(ev: 'closed', id: number): void;
}>();

const zIndex = os.claimZIndex('high');
const showing = ref(true);
const actionButton = useTemplateRef('actionButton');
const top = ref<string>();
const viewport = window.visualViewport;

function place() {
	top.value = 'calc(' + (viewport?.offsetTop ?? 0) + 'px + max(8px, env(safe-area-inset-top)))';
}

let timer: number | undefined;

function pause() {
	window.clearTimeout(timer);
}

function start() {
	pause();
	if (props.paused || !showing.value || (actionButton.value && actionButton.value === window.document.activeElement)) return;
	timer = window.setTimeout(() => {
		showing.value = false;
	}, props.action ? 6500 : 2400);
}

function run() {
	if (!showing.value || props.paused) return;
	pause();
	showing.value = false;
	props.action?.run();
}

watch(() => props.paused, start);
onMounted(() => {
	place();
	viewport?.addEventListener('resize', place);
	viewport?.addEventListener('scroll', place);
	start();
});
onUnmounted(() => {
	pause();
	viewport?.removeEventListener('resize', place);
	viewport?.removeEventListener('scroll', place);
});
</script>

<style lang="scss" module>
.transition_toast_enterActive,
.transition_toast_leaveActive {
	transition: opacity 160ms !important;

	@media (prefers-reduced-motion: reduce) {
		transition: none !important;
	}
}
.transition_toast_enterFrom,
.transition_toast_leaveTo {
	opacity: 0;
}

.root {
	position: fixed;
	left: 0;
	right: 0;
	top: 8px;
	margin: 0 auto;
	min-width: min(148px, calc(100% - 32px));
	max-width: min(440px, calc(100% - 32px));
	width: max-content;
	box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
	border-radius: var(--MI-radius);
	overflow: clip;
	text-align: center;
	pointer-events: none;
}

.message {
	padding: 10px 16px;
	line-height: 1.5;
	overflow-wrap: anywhere;
}

.message:has(+ .action) {
	padding-bottom: 0;
}

.action {
	pointer-events: auto;
	min-height: 44px;
	padding: 0 16px;
}
</style>
