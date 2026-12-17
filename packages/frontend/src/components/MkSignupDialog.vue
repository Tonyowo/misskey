<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialog"
	:width="424"
	branded
	:height="null"
	closeButtonPosition="right"
	@esc="onClose"
	@close="onClose"
	@closed="onClosed"
>
	<template #header>{{ i18n.ts._communityLayout.newAccount }}</template>

	<div style="overflow-x: clip;">
		<Transition
			mode="out-in"
			:enterActiveClass="$style.transition_x_enterActive"
			:leaveActiveClass="$style.transition_x_leaveActive"
			:enterFromClass="$style.transition_x_enterFrom"
			:leaveToClass="$style.transition_x_leaveTo"
		>
			<template v-if="!accepted && hasRules">
				<XServerRules @done="accepted = true" @cancel="onClose"/>
			</template>
			<template v-else>
				<XSignup ref="form" :autoSet="autoSet" @signup="onSignup" @signupEmailPending="onSignupEmailPending"/>
			</template>
		</Transition>
		<button v-if="canSignin" type="button" class="_textButton" :class="$style.signin" :disabled="form?.submitting" data-testid="signup-to-signin" @click="openSignin">{{ i18n.ts._communityLayout.signinLink }}</button>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { useTemplateRef, ref, computed } from 'vue';
import * as Misskey from 'misskey-js';
import XSignup from '@/components/MkSignupDialog.form.vue';
import XServerRules from '@/components/MkSignupDialog.rules.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';

withDefaults(defineProps<{
	canSignin?: boolean;
	autoSet?: boolean;
}>(), {
	autoSet: false,
});

const emit = defineEmits<{
	(ev: 'done', res: Misskey.entities.SignupResponse): void;
	(ev: 'cancelled'): void;
	(ev: 'signin'): void;
	(ev: 'closed'): void;
}>();

const form = useTemplateRef('form');
const dialog = useTemplateRef('dialog');

const hasRules = computed(() => instance.serverRules.length > 0 || !!instance.tosUrl || !!instance.privacyPolicyUrl);
const accepted = ref(false);

let switching = false;

function openSignin() {
	if (form.value?.submitting || switching) return;
	switching = true;
	dialog.value?.close();
}

function onClosed() {
	if (switching) emit('signin');
	emit('closed');
}

function onClose() {
	if (switching || form.value?.submitting) return;
	emit('cancelled');
	dialog.value?.close();
}

function onSignup(res: Misskey.entities.SignupResponse) {
	emit('done', res);
	dialog.value?.close();
}

function onSignupEmailPending() {
	dialog.value?.close();
}
</script>

<style lang="scss" module>
.signin {
	display: block;
	margin: 0 auto var(--MI-authBottom);
	font-weight: 500;
	min-height: 44px;
}

.transition_x_enterActive,
.transition_x_leaveActive {
	transition: opacity 160ms, transform 160ms;

	@media (prefers-reduced-motion: reduce) {
		transition: none;
		transform: none;
	}
}
.transition_x_enterFrom {
	opacity: 0;
	transform: translateX(50px);
}
.transition_x_leaveTo {
	opacity: 0;
	transform: translateX(-50px);
}
</style>
