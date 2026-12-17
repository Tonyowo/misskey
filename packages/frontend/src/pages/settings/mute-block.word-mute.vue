<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps" :class="$style.form">
	<MkTextarea v-model="literal" :ariaLabel="labels.literal" :disabled="saving" :placeholder="labels.example">
		<template #label>{{ labels.literal }}</template>
		<template #caption>{{ labels.literalHint }}</template>
	</MkTextarea>
	<details>
		<summary :class="$style.summary">{{ labels.advanced }} ({{ advanced.split('\n').filter(line => line.trim()).length }})</summary>
		<MkTextarea v-model="advanced" :ariaLabel="labels.advanced" :disabled="saving" :spellcheck="false">
			<template #caption>{{ labels.advancedHint }}</template>
		</MkTextarea>
	</details>
	<slot/>
	<MkButton primary full large rounded :class="$style.save" :disabled="!changed || saving" @click="save()">{{ i18n.ts.save }}</MkButton>
</div>
</template>

<script lang="ts">
// Keep unsaved text across nested settings routes, never in persistent storage.
const drafts = new Map<string, { literal: string; advanced: string }>();
</script>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { ensureSignin } from '@/i.js';
import { parseRules, renderRules } from '@/utility/word-mute-rules.js';

const props = defineProps<{
	hard?: boolean;
	muted: (string[] | string)[];
	save: (rules: (string[] | string)[]) => Promise<void>;
}>();

const labels = i18n.ts._communitySafety;
const original = ref(renderRules(props.muted));
const draftKey = ensureSignin().id + (props.hard ? ':hard' : ':soft');
const draft = drafts.get(draftKey) ?? original.value;
const literal = ref(draft.literal);
const advanced = ref(draft.advanced);
const saving = ref(false);
const changed = computed(() => literal.value !== original.value.literal || advanced.value !== original.value.advanced);

watch([literal, advanced], () => {
	if (changed.value) drafts.set(draftKey, { literal: literal.value, advanced: advanced.value });
	else drafts.delete(draftKey);
}, { flush: 'sync' });

function sync(rules: (string[] | string)[]) {
	original.value = renderRules(rules);
	literal.value = original.value.literal;
	advanced.value = original.value.advanced;
}

watch(() => props.muted, rules => {
	if (!changed.value && !saving.value) sync(rules);
});

async function save() {
	if (!changed.value || saving.value) return;
	const rules = parseRules(literal.value, advanced.value, props.muted);
	if (typeof rules === 'number') {
		os.alert({
			type: 'error',
			title: i18n.ts.regexpError,
			text: i18n.tsx._communitySafety.invalidRule({ line: rules }),
		});
		return;
	}

	saving.value = true;
	try {
		await props.save(rules);
		drafts.delete(draftKey);
		sync(rules);
	} catch {
		// apiWithDialog already displayed the error. Keep the edits for retry.
	} finally {
		saving.value = false;
	}
}
</script>

<style lang="scss" module>
.form textarea {
	min-height: 100px;
	height: 100px;
	background: var(--MI_THEME-bg);
	border-radius: 12px;
	padding: 14px;
}

.save { max-width: 326px; }
@media (max-width: 740px) { .save { max-width: none; } }

.summary {
	cursor: pointer;
	padding-block: 12px;
}
</style>
