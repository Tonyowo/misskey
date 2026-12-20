<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.cover, { [$style.album]: work.category === 'music' }]">
	<img v-if="src && !failed" :src="src" alt="" loading="lazy" referrerpolicy="no-referrer" @error="failed = true"/>
	<i v-else class="ti ti-photo-off" aria-hidden="true"></i>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';

const props = defineProps<{ work: { cover: string; category?: string } }>();
const failed = ref(false);
const src = computed(() => props.work.cover && getProxiedImageUrl(props.work.cover, 'preview'));
watch(src, () => failed.value = false);
</script>

<style lang="scss" module>
.cover {
	display: grid;
	place-items: center;
	aspect-ratio: 0.704;
	&.album { aspect-ratio: 1; }
	border-radius: 9px;
	overflow: hidden;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-size: 24px;
	img { display: block; width: 100%; height: 100%; object-fit: cover; }
}
</style>
