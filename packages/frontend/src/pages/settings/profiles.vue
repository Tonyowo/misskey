<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker path="/settings/profiles" :label="i18n.ts._preferencesProfile.manageProfiles" :keywords="['profile', 'settings', 'preferences', 'manage']" icon="ti ti-settings-cog">
	<div class="_gaps">
		<p class="_caption">{{ i18n.ts._toolbox.backupHint }}</p>
		<MkLoading v-if="loading"/>
		<MkResult v-else-if="failed" type="error">
			<MkButton rounded style="margin: auto;" @click="load">{{ i18n.ts.retry }}</MkButton>
		</MkResult>
		<MkButton v-else primary rounded full :disabled="saving" @click="backup">{{ i18n.ts._preferencesBackup.forceBackup }}</MkButton>
		<MkFolder v-for="item in backups" :key="item.name">
			<template #label>{{ item.name }}</template>
			<MkButton danger @click="del(item)">{{ i18n.ts.delete }}</MkButton>
		</MkFolder>
	</div>
</SearchMarker>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { backupCurrentProfile, deleteCloudBackup, listCloudBackups } from '@/preferences/utility.js';

const backups = ref<Awaited<ReturnType<typeof listCloudBackups>>>([]);
const failed = ref(false);
const loading = ref(true);
const saving = ref(false);

async function backup() {
	if (saving.value) return;
	saving.value = true;
	try {
		if (await backupCurrentProfile()) await load();
	} finally {
		saving.value = false;
	}
}

async function load() {
	loading.value = true;
	failed.value = false;
	try {
		backups.value = await listCloudBackups();
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

async function del(backup: { name: string }) {
	const { canceled } = await os.confirm({ type: 'warning', danger: true, okText: i18n.ts.delete, text: i18n.tsx.removeAreYouSure({ x: backup.name }) });
	if (canceled) return;
	await deleteCloudBackup(backup.name);
	backups.value = backups.value.filter(item => item.name !== backup.name);
}

void load();

definePage(() => ({
	title: i18n.ts._toolbox.backup,
	icon: 'ti ti-settings-cog',
}));
</script>

<style lang="scss" module>
</style>
