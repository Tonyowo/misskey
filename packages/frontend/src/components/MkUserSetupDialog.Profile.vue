<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.fields">
	<button class="_button" type="button" :class="$style.avatarButton" :aria-label="i18n.ts._profile.changeAvatar" :title="i18n.ts._profile.changeAvatar" :disabled="saving" @click="setAvatar">
		<MkAvatar :class="$style.avatar" :user="$i" :link="false"/>
		<span :class="$style.camera"><i class="ti ti-camera" aria-hidden="true"></i></span>
	</button>
	<MkInput v-model="name" large :maxLength="50" :ariaLabel="i18n.ts._profile.name" :disabled="saving" data-testid="user-setup-user-name">
		<template #label>{{ i18n.ts._profile.name }}</template>
	</MkInput>
	<MkTextarea v-model="description" :ariaLabel="i18n.ts._communityLayout.bio" :disabled="saving" data-testid="user-setup-user-description">
		<template #label>{{ i18n.ts._communityLayout.bio }}</template>
	</MkTextarea>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import { i18n } from '@/i18n.js';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import * as os from '@/os.js';
import { updateCurrentAccount } from '@/accounts.js';
import { settingsSession } from '@/pages/settings/session.js';
import { ensureSignin } from '@/i.js';

const $i = ensureSignin();
const checkSession = settingsSession($i);

const name = ref($i.name ?? '');
const description = ref($i.description ?? '');

const saving = ref(false);
const initialName = name.value;
const initialDescription = description.value;
const dirty = computed(() => name.value !== initialName || description.value !== initialDescription);

async function save() {
	if (!dirty.value) return true;
	if (!checkSession()) return false;
	saving.value = true;
	try {
		const updated = await os.apiWithDialog('i/update', {
			...(name.value !== initialName ? { name: name.value.trim() || null } : {}),
			...(description.value !== initialDescription ? { description: description.value || null } : {}),
		}, undefined, {
			'0b3f9f6a-2f4d-4b1f-9fb4-49d3a2fd7191': {
				title: i18n.ts.yourNameContainsProhibitedWords,
				text: i18n.ts.yourNameContainsProhibitedWordsDescription,
			},
		});
		updateCurrentAccount({ name: updated.name, description: updated.description });
		return true;
	} finally {
		saving.value = false;
	}
}

defineExpose({ dirty, save, saving });

async function setAvatar() {
	const files = await os.chooseFileFromPc({ multiple: false });
	const file = files[0];
	if (!file) return;

	let originalOrCropped = file;

	const { canceled } = await os.confirm({
		type: 'question',
		text: i18n.ts.cropImageAsk,
		okText: i18n.ts.cropYes,
		cancelText: i18n.ts.cropNo,
	});

	if (!canceled) {
		const cropped = await os.cropImageFile(file, {
			aspectRatio: 1,
		});
		if (!cropped) return;
		originalOrCropped = cropped;
	}

	if (!checkSession()) return;
	const driveFile = (await os.launchUploader([originalOrCropped], { multiple: false }))[0];

	if (!driveFile || !checkSession()) return;
	saving.value = true;
	try {
		const i = await os.apiWithDialog('i/update', { avatarId: driveFile.id });
		updateCurrentAccount({ avatarId: i.avatarId, avatarUrl: i.avatarUrl });
	} finally {
		saving.value = false;
	}
}
</script>

<style lang="scss" module>
.fields {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 18px;
	padding-bottom: 9px;

	textarea {
		min-height: 97px;
		padding: 12px 14px;
		font-size: 16px;
		// Override the adaptive border only while the field is idle.
		&:not(:hover, :focus) {
			border-color: var(--MI-formBorder) !important;
		}
		border-radius: 12px;
		background: var(--MI-formFieldBg);

		@media (max-width: 600px) {
			min-height: 101px;
		}
	}
}

.avatarButton {
	position: relative;
	margin: 0 auto 1px;
	border-radius: 50%;
}

.camera {
	z-index: 3;
	position: absolute;
	inset-inline-end: -3px;
	bottom: -2px;
	display: grid;
	place-items: center;
	width: 26px;
	height: 26px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	border: 2px solid var(--MI_THEME-panel);
	border-radius: 50%;
}

.avatar {
	display: block;
	width: 74px;
	height: 74px;
}
</style>
