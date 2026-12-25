<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps" :class="$style.section">
	<div v-if="availableServerRules || availableTos || availablePrivacyPolicy" style="text-align: center;">
		{{ instance.disableRegistration ? i18n.ts._firstSteps.prepare : i18n.ts._communityLayout.rules }}
	</div>

	<section v-if="availableServerRules">
		<strong>{{ i18n.ts.serverRules }}</strong>
		<ol :class="$style.rules">
			<li v-for="(item, index) in localizedRules(instance.serverRules)" :key="index" :class="$style.rule"><div :class="$style.ruleText" v-html="item"></div></li>
		</ol>
		<MkSwitch v-model="agreeServerRules" :ariaLabel="rulesLabel" data-testid="signup-rules-server-agree">{{ rulesLabel }}</MkSwitch>
	</section>

	<section v-if="availableTos || availablePrivacyPolicy">
		<div :class="$style.terms">
			<a v-if="instance.tosUrl" :href="policyUrl(instance.tosUrl, 'terms')" class="_link" target="_blank" rel="noopener noreferrer">{{ i18n.ts.termsOfService }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
			<a v-if="instance.privacyPolicyUrl" :href="policyUrl(instance.privacyPolicyUrl, 'privacy')" class="_link" target="_blank" rel="noopener noreferrer">{{ i18n.ts.privacyPolicy }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
		</div>
		<MkSwitch v-model="agreeTosAndPrivacyPolicy" :ariaLabel="agreementLabel" data-testid="signup-rules-tos-privacy-agree">{{ agreementLabel }}</MkSwitch>
	</section>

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
const rulesLabel = computed(() => i18n.tsx.iHaveReadXCarefullyAndAgree({ x: i18n.ts.serverRules }));
const agreementLabel = computed(() => availableTos && availablePrivacyPolicy ? copy.agreement : i18n.tsx.iHaveReadXCarefullyAndAgree({ x: tosPrivacyPolicyLabel.value }));
</script>

<style lang="scss" module>
.section {
	padding: 12px var(--MI-authPadding, 20px) 0;
}

.terms {
	display: flex;
	flex-wrap: wrap;
	gap: 0 18px;
	border-top: 1px solid var(--MI_THEME-divider);
	margin-bottom: 4px;
	a { display: inline-flex; align-items: center; min-height: 44px; gap: 4px; }
}

.rules {
	counter-reset: item;
	list-style: none;
	padding: 0;
	margin: 10px 0 14px;
	display: grid;
	gap: 8px;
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
