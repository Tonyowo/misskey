<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialogEl"
	:width="480"
	:height="null"
	@close="cancel()"
	@closed="emit('closed')"
	@esc="cancel()"
>
	<template #header>{{ i18n.ts.replyVisible }}</template>

	<template #footer>
		<MkButton primary rounded full :disabled="!content.trim()" @click="done">{{ i18n.ts.replyVisibleReturn }}</MkButton>
	</template>
	<div class="_gaps" :class="$style.body">
		<MkInfo>{{ i18n.ts.replyVisibleGuidance }}</MkInfo>
		<MkTextarea
			v-model="content"
			:autofocus="true"
			:mfmAutocomplete="true"
			:mfmPreview="true"
		>
			<template #label>{{ i18n.ts.replyVisiblePlaceholder }}</template>
		</MkTextarea>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { ref, useTemplateRef } from 'vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	defaultValue?: string;
}>();

const emit = defineEmits<{
	(ev: 'done', result: { canceled: true } | { canceled: false; result: string }): void;
	(ev: 'closed'): void;
}>();

const dialogEl = useTemplateRef('dialogEl');
const content = ref(props.defaultValue ?? '');

function done() {
	const result = content.value.trim();
	if (result === '') return;

	emit('done', { canceled: false, result });
	dialogEl.value?.close();
}

function cancel() {
	emit('done', { canceled: true });
	dialogEl.value?.close();
}
</script>

<style lang="scss" module>
.body {
	--MI-textareaMinHeight: 96px;
	padding: 20px 24px 12px;
}
</style>
