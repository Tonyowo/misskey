<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.form">
	<div :class="$style.fields">
		<form autocomplete="new-password" @submit.prevent="onSubmit">
			<MkInput v-if="instance.disableRegistration" v-model="invitationCode" :disabled="submitting" large :ariaLabel="i18n.ts.invitationCode" type="text" :spellcheck="false" required data-testid="signup-invitation-code">
				<template #label>{{ i18n.ts.invitationCode }}</template>
				<template #prefix><i class="ti ti-key"></i></template>
			</MkInput>
			<MkInput v-model="username" :disabled="submitting" large :ariaLabel="i18n.ts.username" type="text" pattern="^[a-zA-Z0-9_]{1,20}$" :spellcheck="false" autocapitalize="none" autocomplete="username" required data-testid="signup-username" @update:modelValue="onChangeUsername">
				<template #label>{{ i18n.ts.username }}</template>
				<template #caption>
					<div>{{ i18n.ts._communityLayout.setupUsername }}</div>
					<div role="status">
						<span v-if="usernameState === 'wait'" style="color: var(--MI_THEME-muted)"><MkLoading :em="true"/> {{ i18n.ts.checking }}</span>
						<span v-else-if="usernameState === 'ok'" style="color: var(--MI_THEME-success)"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.available }}</span>
						<span v-else-if="usernameState === 'unavailable'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._firstSteps.unavailable }}</span>
						<span v-else-if="usernameState === 'error'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._firstSteps.network }} <button type="button" class="_textButton" @click="onChangeUsername">{{ i18n.ts.retry }}</button></span>
						<span v-else-if="usernameState === 'invalid-format'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.usernameInvalidFormat }}</span>
						<span v-else-if="usernameState === 'min-range'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.tooShort }}</span>
						<span v-else-if="usernameState === 'max-range'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.tooLong }}</span>
					</div>
				</template>
			</MkInput>
			<MkInput v-if="instance.emailRequiredForSignup" v-model="email" :disabled="submitting" large :ariaLabel="i18n.ts.email" :debounce="450" autocomplete="email" autocapitalize="none" type="email" :spellcheck="false" required data-testid="signup-email" @change="onInputEmail" @update:modelValue="onChangeEmail">
				<template #label>{{ i18n.ts.email }}</template>
				<template #caption>
					<div role="status">
						<span v-if="emailState === 'wait'" style="color: var(--MI_THEME-muted)"><MkLoading :em="true"/> {{ i18n.ts.checking }}</span>
						<span v-else-if="emailState === 'ok'" style="color: var(--MI_THEME-success)"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.available }}</span>
						<span v-else-if="emailState === 'unavailable:used'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._emailUnavailable.used }}</span>
						<span v-else-if="emailState === 'unavailable:format'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._emailUnavailable.format }}</span>
						<span v-else-if="emailState === 'unavailable:disposable'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._emailUnavailable.disposable }}</span>
						<span v-else-if="emailState === 'unavailable:banned'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._emailUnavailable.banned }}</span>
						<span v-else-if="emailState === 'unavailable:mx'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._emailUnavailable.mx }}</span>
						<span v-else-if="emailState === 'unavailable:smtp'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._emailUnavailable.smtp }}</span>
						<span v-else-if="emailState === 'unavailable'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.unavailable }}</span>
						<span v-else-if="emailState === 'error'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts._firstSteps.network }} <button type="button" class="_textButton" @click="onChangeEmail">{{ i18n.ts.retry }}</button></span>
					</div>
				</template>
			</MkInput>
			<MkInput v-model="nickname" :disabled="submitting" large :ariaLabel="i18n.ts._communityLayout.signupNickname" type="text" autocomplete="nickname" data-testid="signup-nickname" @update:modelValue="invalidName = false">
				<template #label>{{ i18n.ts._communityLayout.signupNickname }}</template>
				<template #caption>
					<span v-if="invalidName || nameTooLong" role="alert" style="color: var(--MI_THEME-error)">{{ nameTooLong ? i18n.ts.tooLong : i18n.ts.yourNameContainsProhibitedWords }}</span>
					<span v-else>{{ i18n.ts._communityLayout.signupNicknameHint }}</span>
				</template>
			</MkInput>
			<MkInput v-model="password" :disabled="submitting" large :ariaLabel="i18n.ts._communityLayout.createPassword" type="password" autocomplete="new-password" required data-testid="signup-password" @update:modelValue="onChangePassword">
				<template #label>{{ i18n.ts._communityLayout.createPassword }}</template>
				<template #caption>
					<span v-if="passwordStrength == 'low'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.weakPassword }}</span>
					<span v-if="passwordStrength == 'medium'" style="color: var(--MI_THEME-warn)"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.normalPassword }}</span>
					<span v-if="passwordStrength == 'high'" style="color: var(--MI_THEME-success)"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.strongPassword }}</span>
				</template>
			</MkInput>
			<MkInput v-model="retypedPassword" :disabled="submitting" large :ariaLabel="i18n.ts._communityLayout.repeatPassword" type="password" autocomplete="new-password" required data-testid="signup-password-retype">
				<template #label>{{ i18n.ts._communityLayout.repeatPassword }}</template>
				<template #caption>
					<span v-if="passwordRetypeState == 'match'" style="color: var(--MI_THEME-success)"><i class="ti ti-check ti-fw"></i> {{ i18n.ts.passwordMatched }}</span>
					<span v-if="passwordRetypeState == 'not-match'" style="color: var(--MI_THEME-error)"><i class="ti ti-alert-triangle ti-fw"></i> {{ i18n.ts.passwordNotMatched }}</span>
				</template>
			</MkInput>
			<MkCaptcha v-if="instance.enableHcaptcha" ref="hcaptcha" v-model="hCaptchaResponse" :class="$style.captcha" provider="hcaptcha" :sitekey="instance.hcaptchaSiteKey"/>
			<MkCaptcha v-if="instance.enableMcaptcha" ref="mcaptcha" v-model="mCaptchaResponse" :class="$style.captcha" provider="mcaptcha" :sitekey="instance.mcaptchaSiteKey" :instanceUrl="instance.mcaptchaInstanceUrl"/>
			<MkCaptcha v-if="instance.enableRecaptcha" ref="recaptcha" v-model="reCaptchaResponse" :class="$style.captcha" provider="recaptcha" :sitekey="instance.recaptchaSiteKey"/>
			<MkCaptcha v-if="instance.enableTurnstile" ref="turnstile" v-model="turnstileResponse" :class="[$style.captcha, $style.turnstile]" provider="turnstile" :sitekey="instance.turnstileSiteKey"/>
			<MkCaptcha v-if="instance.enableTestcaptcha" ref="testcaptcha" v-model="testcaptchaResponse" :class="$style.captcha" provider="testcaptcha" :sitekey="null"/>
			<MkButton type="submit" :disabled="shouldDisableSubmitting" large primary full rounded data-testid="signup-submit">
				<template v-if="submitting">
					<MkLoading :em="true" :colored="false"/>
				</template>
				<template v-else>{{ i18n.ts._communityLayout.register }}</template>
			</MkButton>
		</form>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref, computed, onBeforeUnmount } from 'vue';
import * as Misskey from 'misskey-js';
import * as config from '@@/js/config.js';
import MkButton from './MkButton.vue';
import { signupIssue } from '@/utility/first-steps.js';
import MkInput from './MkInput.vue';
import type { Captcha } from '@/components/MkCaptcha.vue';
import MkCaptcha from '@/components/MkCaptcha.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { login } from '@/accounts.js';

const props = withDefaults(defineProps<{
	autoSet?: boolean;
}>(), {
	autoSet: false,
});

const emit = defineEmits<{
	(ev: 'signup', user: Misskey.entities.SignupResponse): void;
	(ev: 'signupEmailPending'): void;
}>();

const hcaptcha = ref<Captcha | undefined>();
const mcaptcha = ref<Captcha | undefined>();
const recaptcha = ref<Captcha | undefined>();
const turnstile = ref<Captcha | undefined>();
const testcaptcha = ref<Captcha | undefined>();

const username = ref<string>('');
const nickname = ref('');
const invalidName = ref(false);
const nameTooLong = computed(() => Array.from(nickname.value.trim()).length > 50);
const password = ref<string>('');
const retypedPassword = ref<string>('');
const invitationCode = ref<string>('');
const email = ref('');
const usernameState = ref<null | 'wait' | 'ok' | 'unavailable' | 'error' | 'invalid-format' | 'min-range' | 'max-range'>(null);
const emailState = ref<null | 'wait' | 'ok' | 'unavailable:used' | 'unavailable:format' | 'unavailable:disposable' | 'unavailable:banned' | 'unavailable:mx' | 'unavailable:smtp' | 'unavailable' | 'error'>(null);
const passwordStrength = ref<'' | 'low' | 'medium' | 'high'>('');
const passwordRetypeState = computed(() => {
	if (!retypedPassword.value) return null;
	return password.value === retypedPassword.value ? 'match' : 'not-match';
});
const submitting = ref<boolean>(false);
defineExpose({ submitting });
const hCaptchaResponse = ref<string | null>(null);
const mCaptchaResponse = ref<string | null>(null);
const reCaptchaResponse = ref<string | null>(null);
const turnstileResponse = ref<string | null>(null);
const testcaptchaResponse = ref<string | null>(null);
let usernameAbortController: AbortController | null = null;
let emailAbortController: AbortController | null = null;

const shouldDisableSubmitting = computed((): boolean => {
	return submitting.value ||
		instance.enableHcaptcha && !hCaptchaResponse.value ||
		instance.enableMcaptcha && !mCaptchaResponse.value ||
		instance.enableRecaptcha && !reCaptchaResponse.value ||
		instance.enableTurnstile && !turnstileResponse.value ||
		instance.enableTestcaptcha && !testcaptchaResponse.value ||
		instance.emailRequiredForSignup && emailState.value !== 'ok' ||
		instance.disableRegistration && invitationCode.value.trim() === '' ||
		usernameState.value !== 'ok' || invalidName.value || nameTooLong.value ||
		passwordRetypeState.value !== 'match';
});

function getPasswordStrength(source: string): number {
	let strength = 0;
	let power = 0.018;

	// 英数字
	if (/[a-zA-Z]/.test(source) && /[0-9]/.test(source)) {
		power += 0.020;
	}

	// 大文字と小文字が混ざってたら
	if (/[a-z]/.test(source) && /[A-Z]/.test(source)) {
		power += 0.015;
	}

	// 記号が混ざってたら
	if (/[!\x22\#$%&@'()*+,-./_]/.test(source)) {
		power += 0.02;
	}

	strength = power * source.length;

	return Math.max(0, Math.min(1, strength));
}

let usernameTimer: number | undefined;
onBeforeUnmount(() => {
	window.clearTimeout(usernameTimer);
	usernameAbortController?.abort();
	emailAbortController?.abort();
});

function onChangeUsername(): void {
	window.clearTimeout(usernameTimer);
	// 前の値の問い合わせの結果で状態を上書きしないよう中断する
	usernameAbortController?.abort();
	usernameAbortController = null;

	if (username.value === '') {
		usernameState.value = null;
		return;
	}

	{
		const err =
			!username.value.match(/^[a-zA-Z0-9_]+$/) ? 'invalid-format' :
			username.value.length < 1 ? 'min-range' :
			username.value.length > 20 ? 'max-range' :
			null;

		if (err) {
			usernameState.value = err;
			return;
		}
	}

	usernameState.value = 'wait';
	const abortController = new AbortController();
	usernameAbortController = abortController;

	const candidate = username.value;
	usernameTimer = window.setTimeout(() => {
		misskeyApi('username/available', {
			username: candidate,
		}, undefined, abortController.signal).then(result => {
			if (abortController.signal.aborted) return;
			usernameState.value = result.available ? 'ok' : 'unavailable';
		}).catch((err) => {
			if (abortController.signal.aborted) return;
			if (err.name !== 'AbortError') {
				usernameState.value = 'error';
			}
		});
	}, 300);
}

// 入力欄は debounce されていて email が更新されるのは遅延後なので、
// それまでの間に前のアドレスの確認結果で送信できてしまわないよう、打鍵の時点で状態をクリアする
function onInputEmail(ev: Event): void {
	// type="email" は前後の空白を取り除くので、打鍵しても値が変わらないことがある。
	// その場合は update:modelValue が来ないので、状態を維持するか、クリア済みならここで確認し直す
	if ((ev.target as HTMLInputElement).value === email.value) {
		if (emailState.value === null) onChangeEmail();
		return;
	}

	emailAbortController?.abort();
	emailAbortController = null;
	emailState.value = null;
}

function onChangeEmail(): void {
	// 前の値の問い合わせの結果で状態を上書きしないよう中断する
	emailAbortController?.abort();
	emailAbortController = null;

	if (email.value === '') {
		emailState.value = null;
		return;
	}

	emailState.value = 'wait';
	const abortController = new AbortController();
	emailAbortController = abortController;

	misskeyApi('email-address/available', {
		emailAddress: email.value,
	}, undefined, abortController.signal).then(result => {
		if (abortController.signal.aborted) return;
		emailState.value = result.available ? 'ok' :
			result.reason === 'used' ? 'unavailable:used' :
			result.reason === 'format' ? 'unavailable:format' :
			result.reason === 'disposable' ? 'unavailable:disposable' :
			result.reason === 'banned' ? 'unavailable:banned' :
			result.reason === 'mx' ? 'unavailable:mx' :
			result.reason === 'smtp' ? 'unavailable:smtp' :
			'unavailable';
	}).catch((err) => {
		if (abortController.signal.aborted) return;
		if (err.name !== 'AbortError') {
			emailState.value = 'error';
		}
	});
}

function onChangePassword(): void {
	if (password.value === '') {
		passwordStrength.value = '';
		return;
	}

	const strength = getPasswordStrength(password.value);
	passwordStrength.value = strength > 0.7 ? 'high' : strength > 0.3 ? 'medium' : 'low';
}

async function onSubmit(): Promise<void> {
	if (shouldDisableSubmitting.value) return;
	if (instance.emailRequiredForSignup && emailState.value !== 'ok') return;
	submitting.value = true;

	const signupPayload: Misskey.entities.SignupRequest = {
		name: nickname.value.trim() || undefined,
		username: username.value,
		password: password.value,
		emailAddress: email.value,
		invitationCode: invitationCode.value.trim(),
		'hcaptcha-response': hCaptchaResponse.value,
		'm-captcha-response': mCaptchaResponse.value,
		'g-recaptcha-response': reCaptchaResponse.value,
		'turnstile-response': turnstileResponse.value,
		'testcaptcha-response': testcaptchaResponse.value,
	};

	const res = await window.fetch(`${config.apiUrl}/signup`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'Accept-Language': config.lang,
		},
		body: JSON.stringify(signupPayload),
	}).catch(() => null);

	if (res && res.ok) {
		if (res.status === 204 || instance.emailRequiredForSignup) {
			os.alert({
				type: 'success',
				title: i18n.ts._signup.almostThere,
				text: i18n.tsx._signup.emailSent({ email: email.value }),
			});
			emit('signupEmailPending');
		} else {
			const resJson = (await res.json()) as Misskey.entities.SignupResponse;

			emit('signup', resJson);

			if (props.autoSet) {
				await login(resJson.token);
			}
		}
	} else {
		if (res?.status === 400) {
			const failure = await res.json().catch(() => null);
			invalidName.value = failure?.error?.code === 'INVALID_NAME';
		}
		onSignupApiError(res?.status);
	}

	submitting.value = false;
}

function onSignupApiError(status?: number) {
	const issue = signupIssue(status, instance.disableRegistration);
	submitting.value = false;
	hcaptcha.value?.reset?.();
	mcaptcha.value?.reset?.();
	recaptcha.value?.reset?.();
	turnstile.value?.reset?.();
	testcaptcha.value?.reset?.();

	os.alert({
		type: 'error',
		text: invalidName.value ? i18n.ts.yourNameContainsProhibitedWords : issue === 'network' ? i18n.ts._communityLayout.networkFailure :
			issue === 'limit' ? i18n.ts.rateLimitExceeded : i18n.ts._firstSteps[issue],
	});
}
</script>

<style lang="scss" module>
.form {
	background: var(--MI_THEME-panel);
	min-height: 0;
}

.captcha {
	margin: 4px auto;
	max-width: 100%;
}

.turnstile {
	width: min(300px, 100%);

	@container (width < 300px) {
		width: 150px;
	}
}

.fields {
	padding: 16px var(--MI-authPadding, 20px) 4px;

	form {
		container-type: inline-size;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 14px;
	}
}

@media (max-width: 600px) {
	.fields {
		--MI-formHeight: 44px;
		--MI-formLabelGap: 3px;
		--MI-formCaptionGap: 4px;
		padding-top: 8px;
		line-height: 1.45;

		form {
			gap: 10px;
		}
	}
}
</style>
