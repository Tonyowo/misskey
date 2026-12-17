<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkDriveFileThumbnail v-if="file" :file="file" fit="cover" large :class="$style.image"/>
</template>

<script lang="ts" setup>
import { computed, onMounted, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { previewFile } from '../library/preview.js';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useGlobalEvent } from '@/events.js';

const props = defineProps<{ clipId: string }>();
const notes = shallowRef<entities.Note[]>([]);
const file = computed(() => notes.value.map(previewFile).find(Boolean));

onMounted(async () => {
	// The list response has no media. Only load the first few posts of visible tiles.
	notes.value = await misskeyApi('clips/notes', { clipId: props.clipId, limit: 3 }).catch(() => []);
});
useGlobalEvent('noteDeleted', id => {
	notes.value = notes.value.filter(note => note.id !== id);
});
</script>

<style lang="scss" module>
.image { position: absolute; inset: 0; }
</style>
