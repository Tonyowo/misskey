<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<span :class="[$style.face, variant === 'portrait' && $style.portrait]">
	<img v-if="role.image && broken !== role.image" :src="getProxiedImageUrl(role.image, undefined, false, true)" :class="{ [$style.tall]: variant === 'avatar' && tall }" loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer" @load="fit" @error="broken = role.image"/>
	<span v-else aria-hidden="true">{{ Array.from(role.name)[0] }}</span>
</span>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';

withDefaults(defineProps<{
	role: { name: string; image?: string };
	variant?: 'avatar' | 'portrait';
}>(), {
	variant: 'avatar',
});
const broken = ref('');
const tall = ref(false);

function fit(ev: Event) {
	const image = ev.target as HTMLImageElement;
	tall.value = image.naturalHeight > 1.75 * image.naturalWidth;
}
</script>

<style lang="scss" module>
.face {
	display: grid;
	place-items: center;
	width: 54px;
	height: 54px;
	flex: none;
	border-radius: 50%;
	overflow: hidden;
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-size: 20px;

	img { width: 100%; height: 100%; min-width: 0; min-height: 0; object-fit: cover; object-position: center 12%; }
	.tall { object-position: center top; transform: scale(1.85); transform-origin: center top; }
}
.portrait {
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-buttonBg);
	font-size: clamp(30px, 8vw, 54px);
	font-weight: 700;

	img { object-fit: cover; object-position: center top; transform: none; }
}
</style>
