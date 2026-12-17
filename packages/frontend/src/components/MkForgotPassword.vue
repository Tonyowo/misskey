<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialog"
	:width="424"
	:height="null"
	branded
	@close="close"
	@esc="close"
	@closed="emit('closed')"
>
	<template #header>{{ token ? labels.resetTitle : sent ? labels.checkMail : labels.recoverTitle }}</template>

	<div :class="$style.content" data-testid="password-recovery">
		<form v-if="token" :class="$style.form" @submit.prevent="onSubmit">
			<MkInput v-model="password" type="password" large autocomplete="new-password" :ariaLabel="i18n.ts.newPassword" required autofocus :disabled="processing" data-testid="reset-password">
				<template #label>{{ i18n.ts.newPassword }}</template>
			</MkInput>
			<MkInput v-model="confirmation" type="password" large autocomplete="new-password" :ariaLabel="labels.repeatPassword" required :disabled="processing" data-testid="reset-confirm">
				<template #label>{{ labels.repeatPassword }}</template>
				<template v-if="confirmation && confirmation !== password" #caption><span role="alert">{{ i18n.ts.passwordNotMatched }}</span></template>
			</MkInput>
			<MkButton type="submit" full large rounded primary :disabled="processing || !password || password !== confirmation" data-testid="reset-submit">{{ labels.saveLogin }}</MkButton>
		</form>
		<p v-if="token" :class="$style.hint">{{ labels.newPasswordHint }}</p>
		<template v-else>
			<p role="status">{{ sent ? labels.resetSent : instance.enableEmail ? labels.recoverHint : i18n.ts._forgotPassword.contactAdmin }}</p>
			<form v-if="instance.enableEmail && !sent" :class="$style.form" @submit.prevent="onSubmit">
				<MkInput v-model="email" type="email" large autocomplete="email" :ariaLabel="i18n.ts.email" :spellcheck="false" autofocus required :disabled="processing" data-testid="recover-email">
					<template #label>{{ i18n.ts.email }}</template>
				</MkInput>
				<MkButton type="submit" full large rounded primary :disabled="processing" data-testid="recover-submit">{{ labels.sendLink }}</MkButton>
			</form>
			<p v-if="instance.enableEmail && !sent" :class="$style.hint">{{ labels.mailHint }}</p>
			<button class="_textButton" type="button" :disabled="processing" data-testid="recover-back" @click="close">{{ labels.returnLogin }}</button>
		</template>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { ref, useTemplateRef } from 'vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import * as os from '@/os.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ token?: string }>();
const emit = defineEmits<{
	(ev: 'done'): void;
	(ev: 'closed'): void;
}>();

const labels = i18n.ts._communityLayout;
const dialog = useTemplateRef('dialog');
const email = ref('');
const password = ref('');
const confirmation = ref('');
const sent = ref(false);
const processing = ref(false);

function close() {
	if (!processing.value) dialog.value?.close();
}

async function onSubmit() {
	if (processing.value || sent.value) return;
	processing.value = true;
	try {
		if (props.token) {
			if (!password.value || password.value !== confirmation.value) return;
			await os.apiWithDialog('reset-password', { token: props.token, password: password.value });
			dialog.value?.close();
		} else {
			if (!instance.enableEmail || !email.value.trim()) return;
			await os.apiWithDialog('request-reset-password', { email: email.value.trim() });
			sent.value = true;
		}
		emit('done');
	} catch {
		// apiWithDialog reports the error. Preserve the inputs for a retry.
	} finally {
		processing.value = false;
	}
}
</script>

<style lang="scss" module>
.content {
	padding: 16px var(--MI-authPadding) var(--MI-authBottom);
	text-align: center;

	p {
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		font-size: .93rem;
		line-height: 1.8;
		margin: 0 0 17px;
	}

	.hint {
		margin: 12px 0 var(--MI-authHintGap);
	}

	> button {
		margin-top: 0;
		min-height: 42px;
	}

	@media (min-width: 601px) {
		.hint {
			margin-top: 16px;
		}

		p[role=status] {
			margin: 2px 0 21px;
		}
	}

	[role=alert] {
		color: var(--MI_THEME-error);
	}
}

.form {
	display: grid;
	gap: 18px;

	> button {
		margin-top: 3px;
		min-height: 45px;
	}
	grid-template-columns: minmax(0, 1fr);
	text-align: left;
}
</style>
