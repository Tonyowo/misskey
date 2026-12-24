<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 700px; --MI_SPACER-min: 16px; --MI_SPACER-max: 32px;">
		<SearchMarker path="/admin/email-settings" :label="i18n.ts.emailServer" :keywords="['email']" icon="ti ti-mail">
			<div class="_gaps_m" :inert="busy">
				<SearchMarker>
					<MkSwitch v-model="enableEmail">
						<template #label><SearchLabel>{{ i18n.ts.enableEmail }}</SearchLabel> ({{ i18n.ts.recommended }})</template>
						<template #caption><SearchText>{{ i18n.ts.emailConfigInfo }}</SearchText></template>
					</MkSwitch>
				</SearchMarker>

				<MkA class="_link" to="/admin/moderation">{{ i18n.ts.emailRequiredForSignup }} · {{ meta.emailRequiredForSignup ? i18n.ts.enabled : i18n.ts.disabled }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				<FormInfo v-if="mailConflict" warn>{{ i18n.ts._communityPanel.mailLock }}</FormInfo>
				<FormInfo v-else-if="enableEmail && !valid" warn>{{ i18n.ts._communityPanel.mailCheck }}</FormInfo>
				<template v-if="enableEmail">
					<SearchMarker>
						<MkInput v-model="email" type="email">
							<template #label><SearchLabel>{{ i18n.ts.emailAddress }}</SearchLabel></template>
						</MkInput>
					</SearchMarker>

					<SearchMarker>
						<FormSection>
							<template #label><SearchLabel>{{ i18n.ts.smtpConfig }}</SearchLabel></template>

							<div class="_gaps_m" :inert="busy">
								<FormSplit :minWidth="280">
									<SearchMarker>
										<MkInput v-model="smtpHost">
											<template #label><SearchLabel>{{ i18n.ts.smtpHost }}</SearchLabel></template>
										</MkInput>
									</SearchMarker>
									<SearchMarker>
										<MkInput v-model="smtpPort" type="number" :min="1" :max="65535">
											<template #label><SearchLabel>{{ i18n.ts.smtpPort }}</SearchLabel></template>
										</MkInput>
									</SearchMarker>
								</FormSplit>

								<FormSplit :minWidth="280">
									<SearchMarker>
										<MkInput v-model="smtpUser">
											<template #label><SearchLabel>{{ i18n.ts.smtpUser }}</SearchLabel></template>
										</MkInput>
									</SearchMarker>
									<SearchMarker>
										<MkInput v-model="smtpPass" type="password" autocomplete="new-password">
											<template #label><SearchLabel>{{ i18n.ts.smtpPass }}</SearchLabel></template>
										</MkInput>
									</SearchMarker>
								</FormSplit>

								<FormInfo>{{ i18n.ts.emptyToDisableSmtpAuth }}</FormInfo>

								<SearchMarker>
									<MkSwitch v-model="smtpSecure">
										<template #label><SearchLabel>{{ i18n.ts.smtpSecure }}</SearchLabel></template>
										<template #caption><SearchText>{{ i18n.ts.smtpSecureInfo }}</SearchText></template>
									</MkSwitch>
								</SearchMarker>
							</div>
						</FormSection>
					</SearchMarker>
				</template>
			</div>
		</SearchMarker>
	</div>
	<template #footer>
		<div :class="$style.footer">
			<div class="_spacer" style="--MI_SPACER-w: 700px; --MI_SPACER-min: 16px; --MI_SPACER-max: 16px;">
				<div :class="$style.actions">
					<MkButton primary rounded full :disabled="busy || !valid || !hasUnsavedChanges" @click="save"><i class="ti ti-check"></i> {{ i18n.ts.save }}</MkButton>
					<MkButton full rounded :disabled="!canTestEmail" @click="testEmail"><i class="ti ti-send"></i> {{ i18n.ts.testEmail }}</MkButton>
				</div>
			</div>
		</div>
	</template>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInput from '@/components/MkInput.vue';
import FormInfo from '@/components/MkInfo.vue';
import FormSplit from '@/components/form/split.vue';
import FormSection from '@/components/form/section.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { fetchInstance, instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import MkButton from '@/components/MkButton.vue';

const meta = await misskeyApi('admin/meta');

const enableEmail = ref(meta.enableEmail);
const email = ref(meta.email);
const smtpSecure = ref(meta.smtpSecure);
const smtpHost = ref(meta.smtpHost);
const smtpPort = ref(meta.smtpPort);
const smtpUser = ref(meta.smtpUser);
const smtpPass = ref(meta.smtpPass);

function getSettings() {
	return {
		enableEmail: enableEmail.value,
		email: email.value?.trim() ?? null,
		smtpSecure: smtpSecure.value,
		smtpHost: smtpHost.value?.trim() ?? null,
		smtpPort: smtpPort.value,
		smtpUser: smtpUser.value,
		smtpPass: smtpPass.value,
	};
}

// 未入力を表す値（null・空文字・数値欄を空にしたときの NaN）を同じものとして比べる
function normalizeSettingValue(value: unknown) {
	if (value === '' || (typeof value === 'number' && Number.isNaN(value))) return null;
	return value;
}

// 配信テストは保存済みの設定で行われるため、未保存の変更がある間や、SMTP サーバーが保存されていない間はテストできないようにする
// メール配信が無効だと送信されずに正常終了し、テストが成功したように見えるため、配信が無効な間もテストできないようにする
const savedSettings = ref(getSettings());
const hasUnsavedChanges = computed(() => {
	const current = getSettings();
	return (Object.keys(current) as (keyof typeof current)[]).some(key => normalizeSettingValue(current[key]) !== normalizeSettingValue(savedSettings.value[key]));
});
const busy = ref(false);
const mailConflict = computed(() => meta.emailRequiredForSignup && !enableEmail.value);
const valid = computed(() => !mailConflict.value && (!enableEmail.value || (
	/^[^\s@]+@[^\s@]+$/.test(email.value?.trim() ?? '') && !!smtpHost.value?.trim() &&
	(smtpPort.value == null || Number.isNaN(smtpPort.value) || (Number.isInteger(smtpPort.value) && smtpPort.value >= 1 && smtpPort.value <= 65535))
)));
const canTestEmail = computed(() => !busy.value && valid.value && !hasUnsavedChanges.value && savedSettings.value.enableEmail && (savedSettings.value.smtpHost ?? '').trim() !== '');

async function testEmail() {
	if (!canTestEmail.value) return;
	busy.value = true;
	try {
		const { canceled, result: destination } = await os.inputText({
			title: i18n.ts.emailAddress,
			type: 'email',
			default: instance.maintainerEmail ?? '',
			placeholder: 'test@example.com',
			minLength: 1,
		});
		if (canceled || !destination?.trim()) return;
		await os.apiWithDialog('admin/send-email', {
			to: destination.trim(),
			subject: i18n.ts.testEmail,
			text: i18n.ts._communityPanel.testBody,
		});
	} catch {
		// apiWithDialog already displays the failure.
	} finally {
		busy.value = false;
	}
}

async function save() {
	if (busy.value || !valid.value || !hasUnsavedChanges.value) return;
	busy.value = true;
	try {
		const settings = getSettings();
		await os.apiWithDialog('admin/update-meta', settings);
		savedSettings.value = settings;
		void fetchInstance(true);
	} catch {
		// apiWithDialog already displays the failure.
	} finally {
		busy.value = false;
	}
}

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts.emailServer,
	icon: 'ti ti-mail',
}));
</script>

<style lang="scss" module>
.actions {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(132px, 100%), 1fr));
	gap: 8px;
}

.footer {
	background: var(--MI_THEME-panel);
	border-top: 1px solid var(--MI_THEME-divider);
	padding-bottom: env(safe-area-inset-bottom);
	-webkit-backdrop-filter: var(--MI-blur, blur(15px));
	backdrop-filter: var(--MI-blur, blur(15px));
}
</style>
