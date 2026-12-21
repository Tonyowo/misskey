<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" appear>
	<div :class="$style.root" class="_gaps_s" :role="type === 'error' ? 'alert' : 'status'">
		<img v-if="image && image !== failedImage" :src="image" alt="" draggable="false" :class="$style.img" @error="failedImage = image"/>
		<i v-else :class="['ti', icon, $style.icon]" aria-hidden="true"></i>

		<div :class="$style.message">{{ message }}</div>
		<slot></slot>
	</div>
</Transition>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';

const props = defineProps<{
	type: 'empty' | 'notFound' | 'error';
	text?: string;
	emptyIcon?: `ti-${string}`;
}>();

const failedImage = ref<string | null>();
const offline = ref(false);

function updateConnection() {
	offline.value = !window.navigator.onLine;
}

watch(() => props.type, (type, _, cleanup) => {
	if (type !== 'error') return;
	updateConnection();
	window.addEventListener('online', updateConnection);
	window.addEventListener('offline', updateConnection);
	cleanup(() => {
		window.removeEventListener('online', updateConnection);
		window.removeEventListener('offline', updateConnection);
	});
}, { immediate: true });

const image = computed(() => props.type === 'empty' ? instance.infoImageUrl :
	props.type === 'notFound' ? instance.notFoundImageUrl : offline.value ? null : instance.serverErrorImageUrl);
const icon = computed(() => props.type === 'empty' ? props.emptyIcon ?? 'ti-inbox' :
	props.type === 'notFound' ? 'ti-file-search' : offline.value ? 'ti-wifi-off' : 'ti-refresh');
const message = computed(() => props.text ?? (props.type === 'empty' ? i18n.ts._communityEditor.empty :
	props.type === 'notFound' ? i18n.ts.notFound : offline.value ? i18n.ts._communityRecovery.offline : i18n.ts._viewFeedback.failed));
</script>

<style lang="scss" module>
.root {
	position: relative;
	text-align: center;
	padding: clamp(24px, 6vh, 48px) 18px;
	overflow-wrap: anywhere;

	> :global(._link) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		align-self: center;
		gap: 4px;
		min-height: 44px;
		max-width: 100%;
		box-sizing: border-box;
		padding-inline: 18px;
		margin-inline: auto;
		border-radius: 99px;
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
		font-weight: 600;

		&:hover {
			text-decoration: none;
			background: color-mix(in srgb, var(--MI_THEME-accent) 16%, var(--MI_THEME-panel));
		}
	}

	> button {
		min-height: 44px;
		margin-inline: auto;
		max-width: 100%;
	}
}

.message {
	color: var(--MI_THEME-fg);
	max-width: 32em;
	text-wrap: balance;
	margin-inline: auto;
	line-height: 1.65;
}

.img {
	vertical-align: bottom;
	max-width: 100%;
	max-height: 128px;
	margin: 0 auto;
	border-radius: 16px;
}

.icon {
	color: var(--MI_THEME-accent);
	display: grid;
	place-items: center;
	width: 52px;
	height: 52px;
	border-radius: 50%;
	background: var(--MI_THEME-accentedBg);
	font-size: 25px;
	margin: 0 auto;
}
</style>
