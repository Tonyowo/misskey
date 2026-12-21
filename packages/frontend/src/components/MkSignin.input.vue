<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.wrapper" data-testid="signin-page-input">
	<div :class="$style.root">
		<!-- ログイン画面メッセージ -->
		<p v-if="message" :class="$style.message">
			{{ message }}
		</p>

		<!-- 外部サーバーへの転送 -->
		<div v-if="openOnRemote && instance.federation !== 'none'" class="_gaps_m">
			<div class="_gaps_s">
				<MkButton type="button" rounded primary style="margin: 0 auto;" @click="openRemote(openOnRemote)">
					{{ i18n.ts.continueOnRemote }} <i class="ti ti-external-link"></i>
				</MkButton>
				<button type="button" class="_button" :class="$style.instanceManualSelectButton" @click="specifyHostAndOpenRemote(openOnRemote)">
					{{ i18n.ts.specifyServerHost }}
				</button>
			</div>
			<div :class="$style.orHr">
				<p :class="$style.orMsg">{{ i18n.ts.or }}</p>
			</div>
		</div>

		<form :class="$style.form" @submit.prevent="onSubmit">
			<MkInput
				ref="identity"
				v-model="identifier"
				large
				:ariaLabel="i18n.ts._communityLayout.identifier"
				:spellcheck="false"
				autocomplete="username webauthn"
				autofocus
				required
				data-testid="signin-username"
			>
				<template #label>{{ i18n.ts._communityLayout.identifier }}</template>
				<template v-if="instance.federation !== 'none' && !identifier.includes('@')" #suffix>@{{ host }}</template>
			</MkInput>
			<MkInput v-if="!requiresChallenge" v-model="password" large :ariaLabel="i18n.ts.password" type="password" required autocomplete="current-password" data-testid="signin-password">
				<template #label>{{ i18n.ts.password }}</template>
			</MkInput>
			<div :class="$style.links">
				<button v-if="usernames.length" type="button" class="_textButton" data-testid="signin-switch" @click="changeAccount">{{ i18n.ts._communityLayout.switchAccount }}</button>
				<button type="button" class="_textButton" data-testid="signin-recover" @click="emit('recover', $event.currentTarget as HTMLButtonElement)">{{ i18n.ts._communityLayout.forgotLink }}</button>
			</div>
			<MkButton type="submit" large primary rounded full data-testid="signin-page-input-continue">{{ requiresChallenge ? i18n.ts.continue : i18n.ts.login }}</MkButton>
		</form>
		<button v-if="supportsPasskey" class="_textButton" :class="$style.passkey" type="button" @click="emit('passkeyClick', $event)">
			<i class="ti ti-key" aria-hidden="true"></i> {{ i18n.ts._communityLayout.passkeyLogin }}
		</button>
		<small v-if="supportsPasskey" :class="$style.hint">{{ i18n.ts._communityLayout.passkeyHint }}</small>
	</div>
</div>
</template>

<script setup lang="ts">
import { normalizeSigninIdentifier } from '@/utility/first-steps.js';
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { getAccounts } from '@/accounts.js';
import { toUnicode } from 'punycode.js';

import { query, extractDomain } from '@@/js/url.js';
import { host as configHost } from '@@/js/config.js';
import { instance } from '@/instance.js';
import type { OpenOnRemoteOptions } from '@/utility/please-login.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';

const props = withDefaults(defineProps<{
	message?: string,
	openOnRemote?: OpenOnRemoteOptions,
	initialUsername?: string;
}>(), {
	message: '',
	openOnRemote: undefined,
	initialUsername: undefined,
});

type SigninInputMode = 'username' | 'email';

const emit = defineEmits<{
	(ev: 'recover', trigger: HTMLButtonElement): void;
	(ev: 'identifierSubmitted', v: { identifier: string; mode: SigninInputMode; password?: string }): void;
	(ev: 'passkeyClick', v: PointerEvent): void;
}>();

const host = toUnicode(configHost);

const identifier = ref(props.initialUsername ?? '');
const password = ref('');
const identity = useTemplateRef('identity');
const supportsPasskey = browserSupportsWebAuthn();
const requiresChallenge = computed(() => instance.enableHcaptcha || instance.enableMcaptcha || instance.enableRecaptcha || instance.enableTurnstile || instance.enableTestcaptcha);

const usernames = ref<string[]>([]);
onMounted(async () => {
	usernames.value = (await getAccounts()).filter(account => account.host === configHost).map(account => account.username);
});

async function changeAccount(event: MouseEvent) {
	await os.popupMenu(usernames.value.map(username => ({
		text: '@' + username,
		action: () => {
			password.value = '';
			identifier.value = username;
			identity.value?.focus();
		},
	})), event.currentTarget as HTMLElement);
}

function isValidEmailAddress(value: string): boolean {
	const input = window.document.createElement('input');
	input.type = 'email';
	input.value = value;
	return input.checkValidity();
}

function onSubmit(): void {
	const value = normalizeSigninIdentifier(identifier.value);
	if (value === '' || (!requiresChallenge.value && !password.value)) return;
	const mode = value.includes('@') ? 'email' : 'username';
	if (mode === 'email' && !isValidEmailAddress(value)) {
		os.alert({
			type: 'error',
			title: i18n.ts.signinInvalidEmailTitle,
			text: i18n.ts.signinInvalidEmail,
		});
		return;
	}
	emit('identifierSubmitted', {
		identifier: value,
		mode,
		password: requiresChallenge.value ? undefined : password.value,
	});
}

//#region Open on remote
function openRemote(options: OpenOnRemoteOptions, targetHost?: string): void {
	switch (options.type) {
		case 'web':
		case 'lookup': {
			let _path: string;

			if (options.type === 'lookup') {
				// TODO: v2024.7.0以降が浸透してきたら正式なURLに変更する▼
				// _path = `/lookup?uri=${encodeURIComponent(_path)}`;
				_path = `/authorize-follow?acct=${encodeURIComponent(options.url)}`;
			} else {
				_path = options.path;
			}

			if (targetHost) {
				window.open(`https://${targetHost}${_path}`, '_blank', 'noopener');
			} else {
				window.open(`https://misskey-hub.net/mi-web/?path=${encodeURIComponent(_path)}`, '_blank', 'noopener');
			}
			break;
		}
		case 'share': {
			const params = query(options.params);
			if (targetHost) {
				window.open(`https://${targetHost}/share?${params}`, '_blank', 'noopener');
			} else {
				window.open(`https://misskey-hub.net/share/?${params}`, '_blank', 'noopener');
			}
			break;
		}
	}
}

async function specifyHostAndOpenRemote(options: OpenOnRemoteOptions): Promise<void> {
	const { canceled, result: hostTemp } = await os.inputText({
		title: i18n.ts.inputHostName,
		placeholder: 'misskey.example.com',
	});

	if (canceled) return;

	let targetHost: string | null = hostTemp;

	// ドメイン部分だけを取り出す
	targetHost = extractDomain(targetHost ?? '');
	if (targetHost == null) {
		os.alert({
			type: 'error',
			title: i18n.ts.invalidValue,
			text: i18n.ts.tryAgain,
		});
		return;
	}
	openRemote(options, targetHost);
}
//#endregion
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.message {
	margin: 0;
	text-align: center;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: .93rem;
	line-height: 1.6;
}

.wrapper {
	display: flex;
	align-items: center;
	width: 100%;

	> .root {
		width: 100%;
	}
}

.form {
	display: grid;
	gap: 18px;
	min-width: 0;
	grid-template-columns: minmax(0, 1fr);
}

.links {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	margin-block: -9px -13px;
	font-weight: 500;

	button {
		min-height: 44px;
	}
}

.passkey {
	margin: -12px auto 0;
	font-weight: 500;
	min-height: 44px;
}

.instanceManualSelectButton {
	display: block;
	text-align: center;
	opacity: .7;
	font-size: .8em;

	&:hover {
		text-decoration: underline;
	}
}

.orHr {
	position: relative;
	margin: .4em auto;
	width: 100%;
	height: 1px;
	background: var(--MI_THEME-divider);
}

.orMsg {
	position: absolute;
	top: -.6em;
	display: inline-block;
	padding: 0 1em;
	background: var(--MI_THEME-panel);
	font-size: 0.8em;
	color: var(--MI_THEME-muted);
	margin: 0;
	left: 50%;
	transform: translateX(-50%);
}

.hint {
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: .93rem;
	line-height: 1.8;
	text-align: center;
	margin-block: calc(var(--MI-authHintGap, 8px) - 18px) calc(var(--MI-authHintGap, 8px) - 2px);
}
</style>
