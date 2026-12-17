<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<AccountPanel :title="title" :securityChild="child">
	<form v-if="section === 'password'" @submit.prevent="change">
		<label :class="ui.field">{{ i18n.ts.newPassword }}
			<input v-model="password" type="password" autocomplete="new-password" required :disabled="busy"/>
		</label>
		<label :class="ui.field">{{ i18n.ts._communityLayout.repeatPassword }}
			<input v-model="confirmation" type="password" autocomplete="new-password" required :disabled="busy"/>
		</label>
		<p v-if="confirmation && confirmation !== password" role="alert">{{ i18n.ts.passwordNotMatched }}</p>
		<button type="submit" class="_buttonPrimary" :class="ui.save" :disabled="busy || !password || password !== confirmation">{{ i18n.ts.changePassword }}</button>
	</form>
	<X2fa v-else-if="section === 'twofa' || section === 'keys'" :mode="section"/>
	<SearchMarker v-else path="/settings/security" :label="i18n.ts._communityAccount.security" :keywords="['security']" icon="ti ti-shield-check">
		<SearchMarker markerId="password" :keywords="['password']">
			<MkA to="/settings/security#password" :class="ui.row">
				<i class="ti ti-chevron-right" aria-hidden="true"></i><span><SearchLabel>{{ i18n.ts.changePassword }}</SearchLabel></span><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<SearchMarker markerId="keys" :keywords="['key', 'passkey', i18n.ts.securityKeyAndPasskey, i18n.ts.passwordLessLogin, i18n.ts.passwordLessLoginDescription]">
			<MkA to="/settings/security#keys" :class="ui.row">
				<i class="ti ti-chevron-right" aria-hidden="true"></i><span><SearchLabel>{{ i18n.ts._communityAccount.keys }}</SearchLabel></span><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<SearchMarker markerId="twofa" :keywords="['2fa', 'totp', i18n.ts.totp, i18n.ts['2fa']]">
			<MkA to="/settings/security#twofa" :class="ui.row">
				<i class="ti ti-chevron-right" aria-hidden="true"></i><span><SearchLabel>{{ i18n.ts._communityAccount.twofa }}</SearchLabel></span>
				<i v-if="$i.twoFactorEnabled" class="ti ti-check" :aria-label="i18n.ts.enabled"></i>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<SearchMarker :keywords="['signin', 'login', 'history', 'log', i18n.ts.signinHistory]">
			<div :class="ui.field">
				<header :class="$style.history">
					<SearchLabel>{{ i18n.ts._communityAccount.history }}</SearchLabel>
					<button class="_button" :aria-label="i18n.ts.filter" :aria-expanded="filters" @click="filters = !filters"><i class="ti ti-filter" aria-hidden="true"></i></button>
				</header>
				<MkPagination :paginator="paginator" :withControl="filters" :forceDisableInfiniteScroll="true">
					<template #empty>{{ i18n.ts.noHistory }}</template>
					<template #default="{items}">
						<div v-for="item in items" :key="item.id" :class="$style.record">
							<i :class="item.success ? 'ti ti-check' : 'ti ti-circle-x'" :aria-label="item.success ? labels.ok : labels.failed" :style="{ color: item.success ? 'var(--MI_THEME-success)' : 'var(--MI_THEME-error)' }" role="img"></i>
							<code>{{ item.ip }}</code>
							<MkTime :time="item.createdAt"/>
						</div>
					</template>
				</MkPagination>
			</div>
		</SearchMarker>
		<SearchMarker :keywords="['apps', i18n.ts.installedApps]">
			<MkA to="/settings/apps" :class="ui.row">
				<i class="ti ti-layout-grid" aria-hidden="true"></i><span><SearchLabel>{{ i18n.ts._communityAccount.apps }}</SearchLabel></span><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<SearchMarker :keywords="['regenerate', 'refresh', 'reset', 'token']">
			<details :class="ui.details">
				<summary><SearchLabel>{{ i18n.ts.regenerateLoginToken }}</SearchLabel></summary>
				<p>{{ i18n.ts.regenerateLoginTokenDescription }}</p>
				<MkButton danger @click="regenerateToken"><i class="ti ti-refresh"></i> {{ i18n.ts.regenerateLoginToken }}</MkButton>
			</details>
		</SearchMarker>
	</SearchMarker>
</AccountPanel>
</template>

<script lang="ts" setup>
import { computed, markRaw, onDeactivated, ref, watch } from 'vue';
import X2fa from './2fa.vue';
import AccountPanel from './account-panel.vue';
import ui from './account.module.scss';
import { ensureSignin } from '@/i.js';
import MkButton from '@/components/MkButton.vue';
import MkPagination from '@/components/MkPagination.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { cloudBackup } from '@/preferences/utility.js';
import { signout } from '@/signout.js';
import { store } from '@/store.js';
import { definePage } from '@/page.js';
import { Paginator } from '@/utility/paginator.js';

const filters = ref(false);
const paginator = markRaw(new Paginator('i/signin-history', {
	limit: 5,
}));

const $i = ensureSignin();
const props = defineProps<{ section?: string }>();
const labels = i18n.ts._communityAccount;
const child = computed(() => ['password', 'keys', 'twofa'].includes(props.section ?? ''));
const title = computed(() => props.section === 'password' ? i18n.ts.changePassword : props.section === 'twofa' ? labels.twofa : props.section === 'keys' ? labels.keys : labels.security);
const password = ref('');
const confirmation = ref('');
const busy = ref(false);

function clearPasswords() {
	password.value = '';
	confirmation.value = '';
}

watch(() => props.section, clearPasswords);
onDeactivated(clearPasswords);

async function change() {
	if (busy.value || !password.value || password.value !== confirmation.value) return;
	busy.value = true;
	try {
		const auth = await os.authenticateDialog();
		if (auth.canceled || !password.value) return;
		await os.apiWithDialog('i/change-password', {
			currentPassword: auth.result.password,
			token: auth.result.token,
			newPassword: password.value,
		});
		clearPasswords();
	} finally {
		busy.value = false;
	}
}

async function regenerateToken() {
	const auth = await os.authenticateDialog();
	if (auth.canceled) return;

	const hideWaiting = os.waiting();

	// トークンが消えるので先にバックアップを終わらせる
	if (store.s.enablePreferencesAutoCloudBackup) {
		try {
			await cloudBackup();
		} catch {
			// nop
		}
	}

	try {
		await misskeyApi('i/regenerate-token', {
			password: auth.result.password,
			token: auth.result.token,
		});

		await signout(false);
	} catch (err) {
		hideWaiting();
		throw err;
	}
}

definePage(() => ({ title: title.value, icon: 'ti ti-shield-check' }));
</script>

<style lang="scss" module>
.history {
	display: flex;
	align-items: center;
	justify-content: space-between;
	> button { margin: -12px -8px; width: 44px; height: 44px; }
}

.record {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 30px;
	font-size: 1rem;

	code { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	& + & { margin-top: 8px; border-top: 1px solid var(--MI_THEME-divider); padding-top: 8px; }
}
</style>
