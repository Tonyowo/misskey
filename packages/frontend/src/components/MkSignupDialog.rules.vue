<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps" :class="$style.section">
	<div v-if="availableServerRules || availableTos || availablePrivacyPolicy" style="text-align: center;">
		{{ instance.disableRegistration ? i18n.ts._firstSteps.prepare : i18n.ts._communityLayout.rules }}
	</div>

	<MkFolder v-if="availableServerRules" :defaultOpen="true">
		<template #label>{{ i18n.ts.serverRules }}</template>
		<template #suffix><i v-if="agreeServerRules" class="ti ti-check" style="color: var(--MI_THEME-success)"></i></template>

		<ol class="_gaps_s" :class="$style.rules">
			<li v-for="(item, index) in localizedRules(instance.serverRules)" :key="index" :class="$style.rule"><div :class="$style.ruleText" v-html="item"></div></li>
		</ol>

		<MkSwitch v-model="agreeServerRules" style="margin-top: 16px;" data-testid="signup-rules-server-agree">{{ i18n.tsx.iHaveReadXCarefullyAndAgree({ x: i18n.ts.serverRules }) }}</MkSwitch>
	</MkFolder>

	<MkFolder v-if="availableTos || availablePrivacyPolicy" :defaultOpen="true">
		<template #label>{{ tosPrivacyPolicyLabel }}</template>
		<template #suffix><i v-if="agreeTosAndPrivacyPolicy" class="ti ti-check" style="color: var(--MI_THEME-success)"></i></template>
		<div :class="$style.terms">
			<div v-if="availableTos"><a :href="instance.tosUrl ? policyUrl(instance.tosUrl, 'terms') : undefined" class="_link" target="_blank" rel="noopener noreferrer">{{ i18n.ts.termsOfService }} <i class="ti ti-external-link"></i></a></div>
			<div v-if="availablePrivacyPolicy"><a :href="instance.privacyPolicyUrl ? policyUrl(instance.privacyPolicyUrl, 'privacy') : undefined" class="_link" target="_blank" rel="noopener noreferrer">{{ i18n.ts.privacyPolicy }} <i class="ti ti-external-link"></i></a></div>
		</div>

		<MkSwitch v-model="agreeTosAndPrivacyPolicy" data-testid="signup-rules-tos-privacy-agree" style="margin-top: 16px;">{{ availableTos && availablePrivacyPolicy ? copy.agreement : i18n.tsx.iHaveReadXCarefullyAndAgree({ x: tosPrivacyPolicyLabel }) }}</MkSwitch>
	</MkFolder>

	<div class="_buttonsCenter">
		<MkButton inline rounded @click="emit('cancel')">{{ i18n.ts.cancel }}</MkButton>
		<MkButton inline primary rounded gradate :disabled="!agreed" data-testid="signup-rules-continue" @click="agreed && emit('done')">{{ i18n.ts.continue }} <i class="ti ti-arrow-right"></i></MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import { localizedRules, policyUrl, copy } from '@/utility/community-copy.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkSwitch from '@/components/MkSwitch.vue';

const availableServerRules = instance.serverRules.length > 0;
const availableTos = instance.tosUrl != null && instance.tosUrl !== '';
const availablePrivacyPolicy = instance.privacyPolicyUrl != null && instance.privacyPolicyUrl !== '';

const agreeServerRules = ref(false);
const agreeTosAndPrivacyPolicy = ref(false);

const agreed = computed(() => {
	return (!availableServerRules || agreeServerRules.value) && ((!availableTos && !availablePrivacyPolicy) || agreeTosAndPrivacyPolicy.value);
});

const emit = defineEmits<{
	(ev: 'cancel'): void;
	(ev: 'done'): void;
}>();

const tosPrivacyPolicyLabel = computed(() => {
	if (availableTos && availablePrivacyPolicy) {
		return i18n.ts.tosAndPrivacyPolicy;
	} else if (availableTos) {
		return i18n.ts.termsOfService;
	} else if (availablePrivacyPolicy) {
		return i18n.ts.privacyPolicy;
	} else {
		return '';
	}
});
</script>

<style lang="scss" module>
.section {
	padding: 12px var(--MI-authPadding, 20px) 0;
}

.terms {
	display: flex;
	flex-wrap: wrap;
	gap: 8px 18px;
}

.rules {
	counter-reset: item;
	list-style: none;
	padding: 0;
	margin: 0;
}

.rule {
	display: flex;
	gap: 8px;
	word-break: break-word;

	&::before {
		flex-shrink: 0;
		display: flex;
		counter-increment: item;
		content: counter(item);
		width: 24px;
		height: 24px;
		line-height: 24px;
		background-color: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-size: 13px;
		font-weight: bold;
		align-items: center;
		justify-content: center;
		border-radius: 999px;
	}
}

.ruleText {
	line-height: 1.55;
}
</style>
