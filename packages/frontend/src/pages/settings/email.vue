<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker path="/settings/email" :label="i18n.ts.email" :keywords="['email']" icon="ti ti-mail">
	<AccountPanel :title="i18n.ts.email" securityChild>
		<MkInfo v-if="!instance.enableEmail">{{ i18n.ts.emailNotSupported }}</MkInfo>
		<form @submit.prevent="save">
			<fieldset :disabled="!instance.enableEmail || busy" :class="$style.fields">
				<SearchMarker :keywords="['email', 'address', i18n.ts.emailAddress]">
					<label :class="ui.field">
						<SearchLabel>{{ i18n.ts._communityAccount.address }}</SearchLabel>
						<input v-model="address" type="email" autocomplete="email" :required="instance.emailRequiredForSignup"/>
						<small v-if="address && address === $i.email">{{ $i.emailVerified ? i18n.ts.emailVerified : i18n.ts.verificationEmailSent }}</small>
					</label>
				</SearchMarker>
				<button type="submit" :disabled="!changed" :class="ui.save" class="_buttonPrimary">{{ labels.save }}</button>
			</fieldset>
		</form>
		<SearchMarker :label="i18n.ts.emailNotification" :keywords="['notification', 'email', 'login']">
			<section :class="$style.policy">
				<h3><i class="ti ti-shield-check" aria-hidden="true"></i>{{ labels.securityMail }}</h3>
				<p v-if="instance.enableEmail">{{ $i.email && $i.emailVerified ? labels.securityMailHint : labels.verifyForAlerts }}</p>
				<p>{{ labels.socialMailHint }}</p>
			</section>
			<MkA to="/settings/security" :class="ui.row">
				<i class="ti ti-lock" aria-hidden="true"></i><span>{{ labels.security }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
			<MkA to="/settings/notifications" :class="ui.row">
				<i class="ti ti-bell" aria-hidden="true"></i><span>{{ i18n.ts._communityPreferences.notify }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
	</AccountPanel>
</SearchMarker>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import AccountPanel from './account-panel.vue';
import ui from './account.module.scss';
import MkInfo from '@/components/MkInfo.vue';
import * as os from '@/os.js';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { instance } from '@/instance.js';

const $i = ensureSignin();
const labels = i18n.ts._communityAccount;
const address = ref($i.email ?? '');
const busy = ref(false);
const changed = computed(() => address.value.trim().toLowerCase() !== ($i.email ?? '').trim().toLowerCase());

watch(() => $i.email, (email, previous) => {
	if (address.value === (previous ?? '')) address.value = email ?? '';
});

async function save() {
	if (busy.value || !instance.enableEmail || !changed.value) return;
	busy.value = true;
	try {
		const auth = await os.authenticateDialog();
		if (auth.canceled) return;
		const updated = await os.apiWithDialog('i/update-email', {
			password: auth.result.password,
			token: auth.result.token,
			email: address.value.trim() || null,
		});
		$i.email = updated.email;
		$i.emailVerified = updated.emailVerified;
		address.value = updated.email ?? '';
	} finally {
		busy.value = false;
	}
}

definePage(() => ({ title: i18n.ts.email, icon: 'ti ti-mail' }));
</script>

<style lang="scss" module>
.fields {
	min-width: 0;
	margin: 0;
	border: 0;
	padding: 0;
	&:disabled { opacity: .65; }
	button:disabled { opacity: .55; cursor: default; }
}

.policy {
	margin-top: 24px;
	padding: 16px;
	border-radius: 16px;
	background: var(--MI_THEME-accentedBg);
	line-height: 1.65;

	h3 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 1rem; }
	i { color: var(--MI_THEME-accent); }
	p { margin: 6px 0 0; font-size: .94rem; }
}
</style>
