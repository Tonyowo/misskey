<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 900px;">
		<div class="_gaps">
			<div :class="$style.quick">
				<button class="_button" :aria-pressed="viewMode === 'grid'" @click="viewMode = 'grid'">{{ i18n.ts._communityPanel.gridView }}</button>
				<button class="_button" :aria-pressed="viewMode === 'list'" @click="viewMode = 'list'">{{ i18n.ts._communityPanel.fileList }}</button>
				<button class="_button" style="margin-inline-start: auto;" @click="reset">{{ i18n.ts.reset }}</button>
			</div>
			<div :key="resetKey" :class="$style.filters">
				<MkSelect v-model="origin" :items="originDef">
					<template #label>{{ i18n.ts.instance }}</template>
				</MkSelect>
				<MkInput v-if="origin !== 'local'" v-model="searchHost" debounce type="search">
					<template #label>{{ i18n.ts.host }}</template>
				</MkInput>
				<MkInput v-model="userId" debounce type="search">
					<template #label>{{ i18n.ts.user }} ID</template>
				</MkInput>
				<MkInput v-model="type" :debounce="350" type="search" placeholder="image/png">
					<template #label>{{ i18n.ts.type }} (MIME)</template>
				</MkInput>
			</div>
			<div :class="$style.quick">
				<button v-for="option in media" :key="option.value" class="_button" :aria-pressed="type === option.value" @click="type = option.value">{{ option.label }}</button>
			</div>
			<MkFileListForAdmin :paginator="paginator" :viewMode="viewMode"/>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw, ref } from 'vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkFileListForAdmin from '@/components/MkFileListForAdmin.vue';
import * as os from '@/os.js';
import { lookupFile } from '@/utility/admin-lookup.js';
import { iAmAdmin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { useMkSelect } from '@/composables/use-mkselect.js';
import { Paginator } from '@/utility/paginator.js';

const {
	model: origin,
	def: originDef,
} = useMkSelect({
	items: [
		{ label: i18n.ts.all, value: 'combined' },
		{ label: i18n.ts.local, value: 'local' },
		{ label: i18n.ts.remote, value: 'remote' },
	],
	initialValue: 'local',
});
const media = [
	{ label: i18n.ts.all, value: '' },
	{ label: i18n.ts.image, value: 'image/*' },
	{ label: i18n.ts.video, value: 'video/*' },
	{ label: i18n.ts.audio, value: 'audio/*' },
];
const type = ref('');
const searchHost = ref('');
const userId = ref('');
const viewMode = ref<'grid' | 'list'>('grid');
const paginator = markRaw(new Paginator('admin/drive/files', {
	limit: 10,
	computedParams: computed(() => ({
		type: type.value.trim().toLowerCase() || null,
		userId: userId.value.trim() || null,
		origin: origin.value,
		hostname: origin.value === 'local' ? null : searchHost.value.trim().toLowerCase() || null,
	})),
}));

const resetKey = ref(0);

function reset() {
	resetKey.value++;
	origin.value = 'local';
	searchHost.value = userId.value = type.value = '';
}

function clear() {
	os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.clearCachedFiles,
		text: i18n.ts.clearCachedFilesConfirm,
	}).then(({ canceled }) => {
		if (canceled) return;

		os.apiWithDialog('admin/drive/clean-remote-files', {});
	});
}

const headerActions = computed(() => [{
	text: i18n.ts.lookup,
	icon: 'ti ti-search',
	handler: lookupFile,
}, ...(iAmAdmin && origin.value === 'remote' ? [{
	text: i18n.ts.clearCachedFiles,
	icon: 'ti ti-trash',
	handler: clear,
}] : [])]);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts.files,
	icon: 'ti ti-file-stack',
}));
</script>

<style lang="scss" module>
.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(160px, 100%), 1fr)); gap: 12px; }
@media (max-width: 480px) {
	.filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.filters > :last-child:nth-child(odd) { grid-column: 1 / -1; }
}
.quick {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
	button {
		min-width: 60px;
		padding: 0 10px;
		min-height: 40px;
		border-radius: 20px;
		&[aria-pressed=true] { color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); font-weight: 600; }
	}
}
</style>
