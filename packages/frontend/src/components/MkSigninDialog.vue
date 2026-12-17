<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="modal"
	:width="424"
	:height="null"
	branded
	@click="onClose"
	@close="onClose"
	@esc="onClose"
	@closed="onClosed"
>
	<template #header>{{ i18n.ts._communityLayout.welcomeTitle }}</template>
	<div :class="$style.content" role="dialog" aria-modal="true" :aria-label="i18n.ts.login">
		<MkSignin ref="form" :autoSet="autoSet" :message="message" :openOnRemote="openOnRemote" :initialUsername="initialUsername" @login="onLogin"/>
		<button v-if="autoSet && !$i" type="button" class="_textButton" :class="$style.signup" :disabled="form?.waiting" data-testid="signin-to-signup" @click="openSignup">{{ i18n.ts._communityLayout.signupLink }}</button>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import * as Misskey from 'misskey-js';
import { useTemplateRef } from 'vue';
import type { OpenOnRemoteOptions } from '@/utility/please-login.js';
import MkSignin from '@/components/MkSignin.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';

withDefaults(defineProps<{
	autoSet?: boolean;
	message?: string,
	openOnRemote?: OpenOnRemoteOptions,
	initialUsername?: string;
}>(), {
	autoSet: false,
	message: '',
	openOnRemote: undefined,
	initialUsername: undefined,
});

const emit = defineEmits<{
	(ev: 'done', v: Misskey.entities.SigninFlowResponse & { finished: true }): void;
	(ev: 'closed'): void;
	(ev: 'cancelled'): void;
	(ev: 'signup'): void;
}>();

const form = useTemplateRef('form');
const modal = useTemplateRef('modal');

let switching = false;

function openSignup() {
	if (form.value?.waiting || switching) return;
	switching = true;
	modal.value?.close();
}

function onClosed() {
	if (switching) emit('signup');
	emit('closed');
}

function onClose() {
	if (switching || form.value?.waiting) return;
	emit('cancelled');
	if (modal.value) modal.value.close();
}

function onLogin(res: Misskey.entities.SigninFlowResponse & { finished: true }) {
	emit('done', res);
	if (modal.value) modal.value.close();
}
</script>

<style lang="scss" module>
.content {
	padding: 16px var(--MI-authPadding) var(--MI-authBottom);
}

.signup {
	display: block;
	min-height: 44px;
	margin: 0 auto;
	font-weight: 500;
}
</style>
