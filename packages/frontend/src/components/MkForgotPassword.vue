<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialog"
	:width="480" auth
	:authTitle="token ? labels.resetTitle : form?.sent ? labels.checkMail : labels.recoverTitle"
	:height="null"
	branded
	@close="close"
	@esc="close"
	@closed="emit('closed')"
>
	<template #header>{{ token ? labels.resetTitle : form?.sent ? labels.checkMail : labels.recoverTitle }}</template>

	<MkForgotPasswordForm ref="form" :token="token" @back="dialog?.close()" @done="emit('done')"/>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { useTemplateRef } from 'vue';
import MkForgotPasswordForm from '@/components/MkForgotPassword.form.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { i18n } from '@/i18n.js';

defineProps<{ token?: string }>();
const emit = defineEmits<{
	(ev: 'done'): void;
	(ev: 'closed'): void;
}>();

const labels = i18n.ts._communityLayout;
const form = useTemplateRef('form');
const dialog = useTemplateRef('dialog');

function close() {
	if (!form.value?.processing) dialog.value?.close();
}
</script>
