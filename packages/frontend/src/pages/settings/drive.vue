<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker :class="ui.organized" path="/settings/drive" :label="i18n.ts._mediaManager.media" :keywords="['drive', 'media']" icon="ti ti-photo">
	<SearchMarker :keywords="['capacity', 'usage']">
		<h2 :class="ui.sectionTitle"><i class="ti ti-cloud" aria-hidden="true"></i><SearchLabel>{{ i18n.ts._mediaManager.storage }}</SearchLabel></h2>
		<MkLoading v-if="fetching"/>
		<button v-else-if="usage == null || capacity == null" class="_textButton" @click="loadUsage">{{ i18n.ts.retry }}</button>
		<div v-else class="_caption">
			{{ formatDriveUsage(usage, capacity) }} · {{ formatUploadLimit($i.policies.maxFileSizeMb) }}
			<progress v-if="capacity > 0" :class="$style.meter" :aria-label="i18n.ts.usageAmount" :max="capacity" :value="usage"></progress>
		</div>
		<MkA v-if="$i.isAdmin" to="/my/drive" :class="ui.row"><i class="ti ti-cloud" aria-hidden="true"></i><span>{{ i18n.ts.drive }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA to="/settings/drive/cleaner" :class="ui.row"><i class="ti ti-folder" aria-hidden="true"></i><span>{{ labels.mediaFiles }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	</SearchMarker>
	<h2 :class="ui.sectionTitle"><i class="ti ti-photo" aria-hidden="true"></i>{{ labels.compression }}</h2>
	<SearchMarker :keywords="['default', 'image', 'compression']">
		<label :class="ui.choice">
			<SearchLabel>{{ i18n.ts.image }}</SearchLabel>
			<select v-model="defaultImageCompressionLevel"><option v-for="(level, index) in levels" :key="index" :value="index">{{ level }}</option></select>
		</label>
	</SearchMarker>
	<SearchMarker :keywords="['default', 'video', 'compression']">
		<label :class="ui.choice">
			<SearchLabel>{{ i18n.ts.video }}</SearchLabel>
			<select v-model="defaultVideoCompressionLevel"><option v-for="(level, index) in levels" :key="index" :value="index">{{ level }}</option></select>
		</label>
	</SearchMarker>
	<div class="_caption">{{ labels.compressionHint }}</div>
	<h2 :class="ui.sectionTitle"><i class="ti ti-upload" aria-hidden="true"></i>{{ labels.uploadPrefs }}</h2>
	<SearchMarker :keywords="['keep', 'original', 'filename']">
		<label :class="ui.toggle"><SearchLabel>{{ i18n.ts.keepOriginalFilename }}</SearchLabel><input v-model="keepOriginalFilename" type="checkbox" role="switch"/></label>
		<div class="_caption">{{ i18n.ts.keepOriginalFilenameDescription }}</div>
	</SearchMarker>
	<SearchMarker :keywords="['always', 'mark', 'nsfw', 'sensitive']">
		<label :class="ui.toggle"><SearchLabel>{{ i18n.ts.alwaysMarkSensitive }}</SearchLabel><input :checked="$i.policies.alwaysMarkNsfw || flags.alwaysMarkNsfw" :disabled="saving || $i.policies.alwaysMarkNsfw" type="checkbox" role="switch" @change="saveProfile('alwaysMarkNsfw', $event)"/></label>
		<div v-if="$i.policies.alwaysMarkNsfw" class="_caption">{{ labels.forcedMark }}</div>
	</SearchMarker>
	<SearchMarker :keywords="['auto', 'sensitive']">
		<label :class="ui.toggle"><SearchLabel>{{ i18n.ts._communityPreferences.autoMark }}</SearchLabel><input :checked="flags.autoSensitive" :disabled="saving" type="checkbox" role="switch" @change="saveProfile('autoSensitive', $event)"/></label>
		<div class="_caption">{{ i18n.ts.enableAutoSensitiveDescription }}</div>
	</SearchMarker>
	<SearchMarker :label="i18n.ts.advancedSettings">
		<details v-reveal-search :class="ui.details">
			<summary>{{ i18n.ts.advancedSettings }}</summary>
			<div class="_gaps_m">
				<SearchMarker v-if="$i.isAdmin" :keywords="['default', 'upload', 'folder', 'drive-upload-folder']">
					<FormLink @click="chooseUploadFolder()">
						<SearchLabel>{{ i18n.ts.uploadFolder }}</SearchLabel>
						<template #suffix>{{ uploadFolder ? uploadFolder.name : '-' }}</template>
						<template #icon><i class="ti ti-folder"></i></template>
					</FormLink>
				</SearchMarker>
				<SearchMarker v-slot="watermark" :keywords="['watermark', 'credit']">
					<MkFolder v-if="$i.policies.watermarkAvailable" :canPage="!watermark.isParentOfTarget" :defaultOpen="watermark.isParentOfTarget">
						<template #icon><i class="ti ti-copyright"></i></template>
						<template #label><SearchLabel>{{ i18n.ts.watermark }}</SearchLabel></template>
						<template #caption>{{ i18n.ts._watermarkEditor.tip }}</template>

						<div class="_gaps">
							<div class="_gaps_s">
								<XWatermarkItem
									v-for="(preset, i) in prefer.r.watermarkPresets.value"
									:key="preset.id"
									:preset="preset"
									@updatePreset="onUpdateWatermarkPreset(preset.id, $event)"
									@del="onDeleteWatermarkPreset(preset.id)"
								/>

								<MkButton :aria-label="i18n.ts.add" iconOnly rounded style="margin: 0 auto;" @click="addWatermarkPreset"><i class="ti ti-plus"></i></MkButton>

								<SearchMarker :keywords="['sync', 'watermark', 'preset', 'devices']">
									<MkSwitch :modelValue="watermarkPresetsSyncEnabled" @update:modelValue="changeWatermarkPresetsSyncEnabled">
										<template #label><i class="ti ti-cloud-cog"></i> <SearchLabel>{{ i18n.ts.syncBetweenDevices }}</SearchLabel></template>
									</MkSwitch>
								</SearchMarker>
							</div>

							<hr>

							<SearchMarker :keywords="['default', 'watermark', 'preset']">
								<MkPreferenceContainer k="defaultWatermarkPresetId">
									<MkSelect v-model="defaultWatermarkPresetId" :items="[{ label: i18n.ts.none, value: null }, ...prefer.r.watermarkPresets.value.map(p => ({ label: p.name || i18n.ts.noName, value: p.id }))]">
										<template #label><SearchLabel>{{ i18n.ts.defaultPreset }}</SearchLabel></template>
									</MkSelect>
								</MkPreferenceContainer>
							</SearchMarker>
						</div>
					</MkFolder>
				</SearchMarker>

				<SearchMarker v-slot="frame" :keywords="['label', 'frame', 'credit', 'metadata']">
					<MkFolder :canPage="!frame.isParentOfTarget" :defaultOpen="frame.isParentOfTarget">
						<template #icon><i class="ti ti-device-ipad-horizontal"></i></template>
						<template #label><SearchLabel>{{ i18n.ts.frame }}</SearchLabel></template>
						<template #caption>{{ i18n.ts._imageFrameEditor.tip }}</template>

						<div class="_gaps">
							<div class="_gaps_s">
								<XImageFrameItem
									v-for="(preset, i) in prefer.r.imageFramePresets.value"
									:key="preset.id"
									:preset="preset"
									@updatePreset="onUpdateImageFramePreset(preset.id, $event)"
									@del="onDeleteImageFramePreset(preset.id)"
								/>

								<MkButton :aria-label="i18n.ts.add" iconOnly rounded style="margin: 0 auto;" @click="addImageFramePreset"><i class="ti ti-plus"></i></MkButton>

								<SearchMarker :keywords="['sync', 'frame', 'label', 'preset', 'devices']">
									<MkSwitch :modelValue="imageFramePresetsSyncEnabled" @update:modelValue="changeImageFramePresetsSyncEnabled">
										<template #label><i class="ti ti-cloud-cog"></i> <SearchLabel>{{ i18n.ts.syncBetweenDevices }}</SearchLabel></template>
									</MkSwitch>
								</SearchMarker>
							</div>
						</div>
					</MkFolder>
				</SearchMarker>
			</div>
		</details>
	</SearchMarker>
	<details :class="ui.details">
		<summary>{{ i18n.ts.syncBetweenDevices }}</summary>
		<MkPreferenceContainer k="keepOriginalFilename">{{ i18n.ts.keepOriginalFilename }}</MkPreferenceContainer>
		<MkPreferenceContainer k="defaultImageCompressionLevel">{{ i18n.ts.image }} · {{ labels.compression }}</MkPreferenceContainer>
		<MkPreferenceContainer k="defaultVideoCompressionLevel">{{ i18n.ts.video }} · {{ labels.compression }}</MkPreferenceContainer>
	</details>
</SearchMarker>
</template>

<script lang="ts" setup>
import { onActivated, reactive, ref } from 'vue';
import * as Misskey from 'misskey-js';
import ui from './account.module.scss';
import { useRevealSearch } from './reveal-search.js';
import XWatermarkItem from './drive.WatermarkItem.vue';
import XImageFrameItem from './drive.ImageFrameItem.vue';
import type { WatermarkPreset } from '@/utility/watermark/WatermarkRenderer.js';
import type { ImageFramePreset } from '@/utility/image-frame-renderer/ImageFrameRenderer.js';
import FormLink from '@/components/form/link.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkSelect from '@/components/MkSelect.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { formatDriveUsage, formatUploadLimit } from '@/utility/drive-limits.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { ensureSignin } from '@/i.js';
import { prefer } from '@/preferences.js';
import MkPreferenceContainer from '@/components/MkPreferenceContainer.vue';
import { selectDriveFolder } from '@/utility/drive.js';
import MkFolder from '@/components/MkFolder.vue';
import MkButton from '@/components/MkButton.vue';
import { genId } from '@/utility/id.js';

const $i = ensureSignin();

const fetching = ref(false);
const usage = ref<number | null>(null);
const capacity = ref<number | null>(null);
const uploadFolder = ref<Misskey.entities.DriveFolder | null>(null);
const vRevealSearch = useRevealSearch();
const labels = i18n.ts._communityPreferences;
const levels = [i18n.ts.none, i18n.ts.low, i18n.ts.medium, i18n.ts.high];
const flags = reactive({ alwaysMarkNsfw: $i.alwaysMarkNsfw, autoSensitive: $i.autoSensitive });
const saving = ref(false);

const keepOriginalFilename = prefer.model('keepOriginalFilename');
const defaultWatermarkPresetId = prefer.model('defaultWatermarkPresetId');
const defaultImageCompressionLevel = prefer.model('defaultImageCompressionLevel');
const defaultVideoCompressionLevel = prefer.model('defaultVideoCompressionLevel');

const watermarkPresetsSyncEnabled = ref(prefer.isSyncEnabled('watermarkPresets'));

function changeWatermarkPresetsSyncEnabled(value: boolean) {
	if (value) {
		prefer.enableSync('watermarkPresets').then((res) => {
			if (res == null) return;
			if (res.enabled) watermarkPresetsSyncEnabled.value = true;
		});
	} else {
		prefer.disableSync('watermarkPresets');
		watermarkPresetsSyncEnabled.value = false;
	}
}

const imageFramePresetsSyncEnabled = ref(prefer.isSyncEnabled('imageFramePresets'));

function changeImageFramePresetsSyncEnabled(value: boolean) {
	if (value) {
		prefer.enableSync('imageFramePresets').then((res) => {
			if (res == null) return;
			if (res.enabled) imageFramePresetsSyncEnabled.value = true;
		});
	} else {
		prefer.disableSync('imageFramePresets');
		imageFramePresetsSyncEnabled.value = false;
	}
}

async function loadUsage() {
	if (fetching.value) return;
	fetching.value = true;
	try {
		const info = await misskeyApi('drive');
		capacity.value = info.capacity;
		usage.value = info.usage;
	} catch {
		usage.value = null;
	} finally {
		fetching.value = false;
	}
}

void loadUsage();
onActivated(loadUsage);

if ($i.isAdmin && prefer.s.uploadFolder) {
	misskeyApi('drive/folders/show', {
		folderId: prefer.s.uploadFolder,
	}).then(response => {
		uploadFolder.value = response;
	}).catch(err => {
		if (err?.code === 'NO_SUCH_FOLDER') prefer.commit('uploadFolder', null);
	});
}

function chooseUploadFolder() {
	selectDriveFolder(null).then(async ({ canceled, folders }) => {
		if (canceled) return;
		prefer.commit('uploadFolder', folders[0] ? folders[0].id : null);
		os.success();
		if (prefer.s.uploadFolder) {
			uploadFolder.value = await misskeyApi('drive/folders/show', {
				folderId: prefer.s.uploadFolder,
			});
		} else {
			uploadFolder.value = null;
		}
	});
}

async function addWatermarkPreset() {
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkWatermarkEditorDialog.vue').then(x => x.default), {
		presetEditMode: true,
		preset: null,
		layers: [],
	}, {
		presetOk: (preset) => {
			prefer.commit('watermarkPresets', [...prefer.s.watermarkPresets, preset]);
		},
		closed: () => dispose(),
	});
}

function onUpdateWatermarkPreset(id: string, preset: WatermarkPreset) {
	const index = prefer.s.watermarkPresets.findIndex(p => p.id === id);
	if (index !== -1) {
		prefer.commit('watermarkPresets', [
			...prefer.s.watermarkPresets.slice(0, index),
			preset,
			...prefer.s.watermarkPresets.slice(index + 1),
		]);
	}
}

function onDeleteWatermarkPreset(id: string) {
	const index = prefer.s.watermarkPresets.findIndex(p => p.id === id);
	if (index !== -1) {
		prefer.commit('watermarkPresets', [
			...prefer.s.watermarkPresets.slice(0, index),
			...prefer.s.watermarkPresets.slice(index + 1),
		]);

		if (prefer.s.defaultWatermarkPresetId === id) {
			prefer.commit('defaultWatermarkPresetId', null);
		}
	}
}

function onUpdateImageFramePreset(id: string, preset: ImageFramePreset) {
	const index = prefer.s.imageFramePresets.findIndex(p => p.id === id);
	if (index !== -1) {
		prefer.commit('imageFramePresets', [
			...prefer.s.imageFramePresets.slice(0, index),
			preset,
			...prefer.s.imageFramePresets.slice(index + 1),
		]);
	}
}

function onDeleteImageFramePreset(id: string) {
	const index = prefer.s.imageFramePresets.findIndex(p => p.id === id);
	if (index !== -1) {
		prefer.commit('imageFramePresets', [
			...prefer.s.imageFramePresets.slice(0, index),
			...prefer.s.imageFramePresets.slice(index + 1),
		]);
	}
}

async function addImageFramePreset() {
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkImageFrameEditorDialog.vue').then(x => x.default), {
		presetEditMode: true,
		preset: null,
		params: null,
	}, {
		presetOk: (preset) => {
			prefer.commit('imageFramePresets', [...prefer.s.imageFramePresets, preset]);
		},
		closed: () => dispose(),
	});
}

async function saveProfile(key: keyof typeof flags, event: Event) {
	if (saving.value || (key === 'alwaysMarkNsfw' && $i.policies.alwaysMarkNsfw)) return;
	flags[key] = (event.target as HTMLInputElement).checked;
	saving.value = true;
	try {
		const updated = await os.apiWithDialog('i/update', { [key]: flags[key] });
		$i[key] = updated[key];
	} catch {
		// apiWithDialog displays the failure.
	} finally {
		flags[key] = $i[key];
		saving.value = false;
	}
}

definePage(() => ({
	title: $i.isAdmin ? i18n.ts._toolbox.drive : i18n.ts._mediaManager.media,
	icon: 'ti ti-cloud',
}));
</script>

<style lang="scss" module>
.meter {
	display: block;
	width: 100%;
	height: 10px;
	margin-top: 6px;
	accent-color: var(--MI_THEME-accent);
}
</style>
