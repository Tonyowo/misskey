<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="actions">
	<XFileInfo v-if="!notes" :key="fileId" :fileId="fileId" @notes="notes = true"/>
	<div v-else class="_spacer">
		<MkButton @click="notes = false"><i class="ti ti-chevron-left"></i> {{ i18n.ts._creator.details }}</MkButton>
		<XNotes :key="fileId" :fileId="fileId"/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, defineAsyncComponent, watch } from 'vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import MkButton from '@/components/MkButton.vue';

const props = defineProps<{ fileId: string }>();
const XFileInfo = defineAsyncComponent(() => import('./drive.file.info.vue'));
const XNotes = defineAsyncComponent(() => import('./drive.file.notes.vue'));
const notes = ref(false);
watch(() => props.fileId, () => notes.value = false);
const actions = computed(() => [{
	icon: notes.value ? 'ti ti-info-circle' : 'ti ti-notes',
	text: notes.value ? i18n.ts._creator.details : i18n.ts._fileViewer.attachedNotes,
	handler: () => notes.value = !notes.value,
}]);

definePage(() => ({
	title: notes.value ? i18n.ts._fileViewer.attachedNotes : i18n.ts._creator.details,
	icon: 'ti ti-file',
}));
</script>
