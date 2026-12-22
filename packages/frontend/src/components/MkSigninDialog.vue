<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="modal"
	:width="480"
	:height="null"
	branded auth :class="{ [$style.register]: page === 'signup' }"
	@click="page === 'signin' && onClose()"
	@close="onClose"
	@esc="onClose"
	@closed="emit('closed')"
>
	<template #header><span aria-live="polite">{{ title }}</span></template>
	<div ref="panel" :class="$style.panel" role="dialog" aria-modal="true" :aria-label="title">
		<div v-if="startedSignin" v-show="page === 'signin'" :class="$style.content">
			<MkSignin ref="form" inlineRecovery :autoSet="autoSet" :message="message" :openOnRemote="openOnRemote" :initialUsername="initialUsername" @recover="recover" @login="onLogin"/>
			<button v-if="autoSet && !$i" type="button" class="_textButton" :class="$style.link" :disabled="busy" data-testid="signin-to-signup" @click="change('signup')">{{ labels.signupLink }}</button>
		</div>
		<div v-if="page === 'signup'">
			<MkSignupRules v-if="!accepted && hasRules" @done="acceptRules" @cancel="onClose"/>
			<MkSignupForm v-else ref="signup" :autoSet="autoSet" @signup="onSignup" @signupEmailPending="modal?.close()"/>
			<button v-if="autoSet && !$i" type="button" class="_textButton" :class="[$style.link, $style.bottom]" :disabled="busy" data-testid="signup-to-signin" @click="change('signin')">{{ labels.signinLink }}</button>
		</div>
		<MkForgotPasswordForm v-if="page === 'recover'" ref="recovery" @back="change('signin')"/>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import type * as Misskey from 'misskey-js';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import type { OpenOnRemoteOptions } from '@/utility/please-login.js';
import MkSignin from '@/components/MkSignin.vue';
import MkSignupForm from '@/components/MkSignupDialog.form.vue';
import MkSignupRules from '@/components/MkSignupDialog.rules.vue';
import MkForgotPasswordForm from '@/components/MkForgotPassword.form.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { activeAuthWindows } from '@/utility/feedback.js';

const props = withDefaults(defineProps<{
	initialPage?: 'signin' | 'signup';
	autoSet?: boolean;
	message?: string;
	openOnRemote?: OpenOnRemoteOptions;
	initialUsername?: string;
}>(), {
	initialPage: 'signin',
	autoSet: false,
	message: '',
});

const emit = defineEmits<{
	(ev: 'done', v: Misskey.entities.SigninFlowResponse & { finished: true }): void;
	(ev: 'registered', v: Misskey.entities.SignupResponse): void;
	(ev: 'closed'): void;
	(ev: 'cancelled'): void;
}>();

type Page = 'signin' | 'signup' | 'recover';
const labels = i18n.ts._communityLayout;
const page = ref<Page>(props.initialPage);
const startedSignin = ref(page.value === 'signin');
const accepted = ref(false);
const hasRules = computed(() => instance.serverRules.length > 0 || !!instance.tosUrl || !!instance.privacyPolicyUrl);
const form = useTemplateRef<{ waiting: boolean }>('form');
const signup = useTemplateRef<{ submitting: boolean }>('signup');
const recovery = useTemplateRef('recovery');
const modal = useTemplateRef('modal');
const panel = useTemplateRef('panel');
const busy = computed(() => form.value?.waiting || signup.value?.submitting || recovery.value?.processing);
const title = computed(() => {
	if (page.value === 'signup') return labels.newAccount;
	if (page.value === 'recover') return recovery.value?.sent ? labels.checkMail : labels.recoverTitle;
	return labels.welcomeTitle;
});

onMounted(() => { activeAuthWindows.value++; });
onBeforeUnmount(() => { activeAuthWindows.value--; });

let returnFocus: HTMLButtonElement | undefined;

function recover(trigger: HTMLButtonElement) {
	returnFocus = trigger;
	change('recover');
}

function acceptRules() {
	const height = modal.value?.body?.offsetHeight;
	accepted.value = true;
	void nextTick(() => showPanel(height));
}

function change(next: Page) {
	if (busy.value || page.value === next) return;
	const height = modal.value?.body?.offsetHeight;
	if (next === 'signin') startedSignin.value = true;
	page.value = next;
	void nextTick(() => showPanel(height));
}

function showPanel(previousHeight?: number) {
	const el = panel.value;
	const body = modal.value?.body;
	if (!el || !body) return;
	body.getAnimations().forEach(animation => animation.cancel());
	el.getAnimations().forEach(animation => animation.cancel());
	body.scrollTop = 0;
	if (page.value === 'signin' && returnFocus) {
		returnFocus.focus({ preventScroll: true });
		returnFocus = undefined;
	} else {
		const controls = el.querySelectorAll<HTMLElement>('input:not([type="hidden"]):enabled, button:enabled');
		[...controls].find(control => control.getClientRects().length > 0)?.focus({ preventScroll: true });
	}
	if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
		const height = body.offsetHeight;
		if (previousHeight && previousHeight !== height) {
			body.animate([{ height: previousHeight + 'px' }, { height: height + 'px' }], { duration: 180, easing: 'ease-out' });
		}
		el.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 150, easing: 'ease-out' });
	}
}

function onClose() {
	if (busy.value) return;
	if (page.value === 'recover') {
		change('signin');
		return;
	}
	emit('cancelled');
	modal.value?.close();
}

function onLogin(res: Misskey.entities.SigninFlowResponse & { finished: true }) {
	emit('done', res);
	modal.value?.close();
}

function onSignup(res: Misskey.entities.SignupResponse) {
	emit('registered', res);
	modal.value?.close();
}
</script>

<style lang="scss" module>
@media (max-width: 600px) {
	.register {
		--MI-authLogo: 44px;
		--MI-authTop: 12px;

		.bottom { margin-bottom: 6px; }
	}
}

.panel {
	overflow-x: clip;
}

.content {
	padding: 16px var(--MI-authPadding) var(--MI-authBottom);
}

.link {
	display: block;
	min-height: 44px;
	margin: 0 auto;
	font-weight: 500;
}

.bottom {
	margin-bottom: var(--MI-authBottom);
}
</style>
