<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<img v-if="source && !failed" :key="source" :src="source" alt="" :loading="lazy ? 'lazy' : undefined" referrerpolicy="no-referrer" @error="reject" @load="checkSize"/>
<i v-else-if="icon" :class="icon" aria-hidden="true"></i>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import { prefer } from '@/preferences.js';

const props = defineProps<{ src?: string | null; icon?: string; lazy?: boolean }>();
const source = computed(() => prefer.s.dataSaver.media ? undefined : props.src?.trim());
const failed = ref(false);
watch(source, () => { failed.value = false; });

function reject(event: Event) {
	if ((event.currentTarget as HTMLImageElement).getAttribute('src') === source.value) failed.value = true;
}

function checkSize(event: Event) {
	const image = event.currentTarget as HTMLImageElement;
	if (image.naturalWidth <= 1 || image.naturalHeight <= 1) reject(event);
}
</script>
