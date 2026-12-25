<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.options">
	<p>{{ i18n.ts._initialAccountSetting.theseSettingsCanEditLater }}</p>

	<MkSwitch :ariaLabel="i18n.ts.makeFollowManuallyApprove" :modelValue="account.isLocked" :disabled="saving" @update:modelValue="update('isLocked', $event)">{{ i18n.ts.makeFollowManuallyApprove }}<template #caption>{{ i18n.ts.lockedAccountInfo }}</template></MkSwitch>

	<MkSwitch :ariaLabel="i18n.ts.hideOnlineStatus" :modelValue="account.hideOnlineStatus" :disabled="saving" @update:modelValue="update('hideOnlineStatus', $event)">{{ i18n.ts.hideOnlineStatus }}<template #caption>{{ i18n.ts.hideOnlineStatusDescription }}</template></MkSwitch>

	<MkSwitch :ariaLabel="i18n.ts.noCrawle" :modelValue="account.noCrawle" :disabled="saving" @update:modelValue="update('noCrawle', $event)">{{ i18n.ts.noCrawle }}<template #caption>{{ i18n.ts.noCrawleDescription }}</template></MkSwitch>

	<MkSwitch :ariaLabel="i18n.ts.preventAiLearning" :modelValue="account.preventAiLearning" :disabled="saving" @update:modelValue="update('preventAiLearning', $event)">{{ i18n.ts.preventAiLearning }}<template #caption>{{ i18n.ts.preventAiLearningDescription }}</template></MkSwitch>

</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { i18n } from '@/i18n.js';
import MkSwitch from '@/components/MkSwitch.vue';
import { ensureSignin } from '@/i.js';
import { updateCurrentAccount } from '@/accounts.js';
import { settingsSession } from '@/pages/settings/session.js';
import { apiWithDialog, confirm } from '@/os.js';

const account = ensureSignin();
const checkSession = settingsSession(account);
const saving = ref(false);

defineExpose({ saving });

async function update(key: 'isLocked' | 'hideOnlineStatus' | 'noCrawle' | 'preventAiLearning', value: boolean) {
	if (saving.value) return;
	saving.value = true;
	try {
		if (key === 'isLocked' && !value) {
			const { canceled } = await confirm({ type: 'warning', text: i18n.ts._communityAccount.unlock });
			if (canceled) return;
		}
		if (!checkSession()) return;
		const updated = await apiWithDialog('i/update', { [key]: value });
		updateCurrentAccount({ [key]: updated[key] });
	} catch {
		// apiWithDialog reports the failure. Keep the last confirmed setting.
	} finally {
		saving.value = false;
	}
}
</script>

<style lang="scss" module>
.options {
	> p {
		text-align: center;
		margin: 0;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		font-size: .93rem;
	}

	> div {
		padding-block: 14px;
		border-bottom: 1px solid var(--MI_THEME-divider);
	}
}
</style>
