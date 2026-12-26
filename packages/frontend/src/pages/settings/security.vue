<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<AccountPanel :class="ui.organized" :title="title" :securityChild="child">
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
		<h2 :class="ui.sectionTitle"><i class="ti ti-shield-check" aria-hidden="true"></i>{{ labels.loginMethods }}</h2>
		<SearchMarker markerId="password" :keywords="['password']">
			<MkA to="/settings/security#password" :class="ui.row">
				<i class="ti ti-password" aria-hidden="true"></i><span><SearchLabel>{{ i18n.ts.changePassword }}</SearchLabel></span><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<SearchMarker markerId="keys" :keywords="['key', 'passkey', i18n.ts.securityKeyAndPasskey, i18n.ts.passwordLessLogin, i18n.ts.passwordLessLoginDescription]">
			<MkA to="/settings/security#keys" :class="ui.row">
				<i class="ti ti-fingerprint" aria-hidden="true"></i><span><SearchLabel>{{ i18n.ts._communityAccount.keys }}</SearchLabel></span>
				<small :class="$style.state">{{ $i.securityKeysList?.length || safety.off }}</small><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<SearchMarker markerId="twofa" :keywords="['2fa', 'totp', i18n.ts.totp, i18n.ts['2fa']]">
			<MkA to="/settings/security#twofa" :class="ui.row">
				<i class="ti ti-shield-lock" aria-hidden="true"></i><span><SearchLabel>{{ i18n.ts._communityAccount.twofa }}</SearchLabel></span>
				<small :class="$style.state">{{ $i.twoFactorEnabled ? safety.on : safety.off }}</small>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<MkA v-if="instance.enableEmail" to="/settings/email" :class="ui.row">
			<i class="ti ti-mail-check" aria-hidden="true"></i><span>{{ i18n.ts.email }}</span>
			<small :class="$style.state">{{ $i.emailVerified ? i18n.ts.emailVerified : $i.email ? safety.verify : safety.off }}</small>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<h2 :class="ui.sectionTitle"><i class="ti ti-devices" aria-hidden="true"></i>{{ labels.access }}</h2>
		<SearchMarker :keywords="['apps', i18n.ts.installedApps]">
			<MkA to="/settings/apps" :class="ui.row">
				<i class="ti ti-plug" aria-hidden="true"></i><span><SearchLabel>{{ i18n.ts._communityAccount.apps }}</SearchLabel></span><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<SearchMarker path="/my/discipline" :label="i18n.ts._discipline.title" icon="ti ti-checklist">
			<MkA to="/my/discipline" :class="ui.row">
				<i class="ti ti-checklist" aria-hidden="true"></i><span>{{ i18n.ts._discipline.title }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</SearchMarker>
		<SearchMarker :keywords="['signin', 'login', 'history', 'log', i18n.ts.signinHistory]">
			<div :class="$style.log">
				<header :class="$style.history">
					<h2 :class="ui.sectionTitle"><i class="ti ti-history" aria-hidden="true"></i><SearchLabel>{{ i18n.ts._communityAccount.history }}</SearchLabel></h2>
					<button v-if="hasHistory || showIp" class="_button" :aria-label="showIp ? safety.hideIp : safety.showIp" :title="showIp ? safety.hideIp : safety.showIp" :aria-pressed="showIp" @click="showIp = !showIp"><i class="ti" :class="showIp ? 'ti-eye-off' : 'ti-eye'" aria-hidden="true"></i></button>
					<button v-if="hasHistory || filters" class="_button" :aria-label="i18n.ts.filter" :title="i18n.ts.filter" :aria-expanded="filters" @click="filters = !filters"><i class="ti ti-filter" aria-hidden="true"></i></button>
				</header>
				<MkPagination :paginator="paginator" :withControl="filters" :forceDisableInfiniteScroll="true">
					<template #empty><span :class="$style.state">{{ i18n.ts.noHistory }}</span></template>
					<template #default="{items}">
						<div v-for="item in items" :key="item.id" :class="$style.record">
							<i class="ti" :class="/iPhone|iPad|Android/.test(item.headers?.['user-agent']) ? 'ti-device-mobile' : 'ti-device-desktop'" aria-hidden="true"></i>
							<div>
								<strong>{{ deviceLabel(item.headers?.['user-agent']) || i18n.ts.unknown }}</strong>
								<small><MkTime :time="item.createdAt" mode="absolute"/></small>
								<code v-if="showIp">{{ item.ip }}</code>
							</div>
							<span :class="{ [$style.failed]: !item.success }">{{ item.success ? labels.ok : labels.failed }}</span>
						</div>
					</template>
				</MkPagination>
			</div>
		</SearchMarker>
		<SearchMarker :keywords="['regenerate', 'refresh', 'reset', 'token', i18n.ts.regenerateLoginToken, i18n.ts.logout]">
			<details :class="ui.details">
				<summary><SearchLabel>{{ i18n.ts._communityAccount.allDevices }}</SearchLabel></summary>
				<p>{{ labels.allDevicesHint }}</p>
				<MkButton danger :disabled="busy" @click="regenerateToken"><i class="ti ti-power" aria-hidden="true"></i> {{ i18n.ts._communityAccount.allDevices }}</MkButton>
			</details>
		</SearchMarker>
	</SearchMarker>
</AccountPanel>
</template>

<script lang="ts" setup>
import { computed, markRaw, onDeactivated, ref, watch } from 'vue';
import { useLibraryFilters } from '../library/filters.js';
import X2fa from './2fa.vue';
import AccountPanel from './account-panel.vue';
import ui from './account.module.scss';
import { instance } from '@/instance.js';
import { deviceLabel } from '@/utility/signin-label.js';
import { settingsSession } from './session.js';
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

const safety = i18n.ts._communityProtection;
const showIp = ref(false);
const paginator = markRaw(new Paginator('i/signin-history', {
	limit: 5,
}));
const filters = useLibraryFilters(paginator);
const hasHistory = computed(() => paginator.items.value.length > 0);

const $i = ensureSignin();
const checkSession = settingsSession($i);
const props = defineProps<{ section?: string }>();
const labels = i18n.ts._communityAccount;
const child = computed(() => ['password', 'keys', 'twofa'].includes(props.section ?? ''));
const title = computed(() => props.section === 'password' ? i18n.ts.changePassword : props.section === 'twofa' ? labels.twofa : props.section === 'keys' ? labels.keys : labels.security);
const password = ref('');
const confirmation = ref('');
const busy = ref(false);

function clearPasswords() {
	filters.value = false;
	showIp.value = false;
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
		if (auth.canceled || !password.value || !checkSession()) return;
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
	if (busy.value) return;
	busy.value = true;
	try {
		await resetSessions();
	} finally {
		busy.value = false;
	}
}

async function resetSessions() {
	const auth = await os.authenticateDialog();
	if (auth.canceled || !checkSession()) return;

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
		if (!checkSession()) return;
		await misskeyApi('i/regenerate-token', {
			password: auth.result.password,
			token: auth.result.token,
		});

		if (checkSession()) await signout(false);
	} catch {
		os.alert({ type: 'error', title: i18n.ts.error, text: i18n.ts.tryAgain });
	} finally {
		hideWaiting();
	}
}

definePage(() => ({ title: title.value, icon: 'ti ti-shield-check' }));
</script>

<style lang="scss" module>
.state { font-weight: 400; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
.log { padding-block: 12px; border-bottom: 1px solid var(--MI_THEME-divider); }
.history {
	display: flex;
	align-items: center;
	min-height: 44px;
	> h2:first-child { flex: 1; margin: 0; }
	> button { flex: none; width: 44px; height: 44px; }
	> button[aria-pressed=true], > button[aria-expanded=true] { color: var(--MI_THEME-accent); }
}

.record {
	display: flex;
	align-items: center;
	gap: 12px;
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	padding: 14px;
	overflow-wrap: anywhere;

	> i { color: var(--MI_THEME-accent); font-size: 1.3rem; }
	> div { flex: 1; min-width: 0; }
	small, code { display: block; margin-top: 5px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
	> span { font-size: .9rem; max-width: 35%; }
	.failed { color: var(--MI_THEME-error); }
	& + & { margin-top: 8px; }
}
</style>
