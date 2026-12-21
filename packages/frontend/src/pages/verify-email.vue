<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<Teleport to="body">
	<div :class="styles.backdrop"><MkGuestBackground/></div>
	<MkModalWindow :width="480" :height="null" branded auth :withCloseButton="false">
		<template #header><span aria-live="polite">{{ succeeded ? i18n.ts.emailVerified : i18n.ts._accountMail.verify }}</span></template>
		<div :class="styles.body" role="dialog" aria-modal="true" :aria-label="i18n.ts._accountMail.verify">
			<MkButton v-if="succeeded" large primary full rounded type="routerLink" to="/" linkBehavior="browser">{{ i18n.ts.home }}</MkButton>
			<form v-else class="_gaps_m" @submit.prevent="submit">
				<div>{{ i18n.ts._accountMail.confirm }}</div>
				<MkButton large primary full rounded type="submit" :disabled="submitting">
					{{ submitting ? i18n.ts.processing : i18n.ts._accountMail.verify }}<MkEllipsis v-if="submitting"/>
				</MkButton>
			</form>
		</div>
	</MkModalWindow>
</Teleport>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import MkButton from '@/components/MkButton.vue';
import styles from './auth-link.module.scss';
import MkGuestBackground from '@/components/MkGuestBackground.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const submitting = ref(false);
const succeeded = ref(false);

const props = defineProps<{
	code: string;
}>();

function submit() {
	if (submitting.value) return;
	submitting.value = true;

	misskeyApi('verify-email', {
		code: props.code,
	}).then(() => {
		succeeded.value = true;
		submitting.value = false;
	}).catch(() => {
		submitting.value = false;

		os.alert({
			type: 'error',
			title: i18n.ts.somethingHappened,
			text: i18n.ts.emailVerificationFailedError,
		});
	});
}
</script>
