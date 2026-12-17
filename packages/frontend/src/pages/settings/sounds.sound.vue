<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps_m">
	<MkSelect v-model="type" :items="typeDef">
		<template #label>{{ i18n.ts.sound }}</template>
	</MkSelect>
	<input ref="picker" hidden type="file" accept="audio/*" @change="chooseLocal"/>
	<MkButton inline rounded :disabled="busy" @click="picker?.click()"><i class="ti ti-device-mobile"></i> {{ i18n.ts._mediaManager.localTone }}</MkButton>
	<small>{{ i18n.ts._mediaManager.soundHint }}</small>
	<div v-if="type === '_driveFile_' && driveFileError === true" :class="$style.fileSelectorRoot">
		<MkButton :class="$style.fileSelectorButton" inline rounded primary @click="selectSound">{{ i18n.ts._mediaManager.existing }}</MkButton>
		<div :class="$style.fileErrorRoot">
			<MkCondensedLine>{{ i18n.ts._soundSettings.driveFileError }}</MkCondensedLine>
		</div>
	</div>
	<div v-else-if="type === '_driveFile_'" :class="$style.fileSelectorRoot">
		<MkButton :class="$style.fileSelectorButton" inline rounded primary @click="selectSound">{{ i18n.ts._mediaManager.existing }}</MkButton>
		<div :class="['_nowrap', !fileUrl && $style.fileNotSelected]">{{ friendlyFileName }}</div>
	</div>
	<MkRange v-model="volume" :min="0" :max="1" :step="0.05" :textConverter="(v) => `${Math.floor(v * 100)}%`">
		<template #label>{{ i18n.ts.volume }}</template>
	</MkRange>

	<div class="_buttons">
		<MkButton inline @click="listen"><i class="ti ti-player-play"></i> {{ i18n.ts.listen }}</MkButton>
		<MkButton inline primary :disabled="busy || !hasChanged || driveFileError" @click="save"><i class="ti ti-check"></i> {{ i18n.ts.save }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import type { SoundType } from '@/utility/sound.js';
import type { SoundStore } from '@/preferences/def.js';
import MkSelect from '@/components/MkSelect.vue';
import MkButton from '@/components/MkButton.vue';
import MkRange from '@/components/MkRange.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { useMkSelect } from '@/composables/use-mkselect.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { readTone, storeTone } from '@/utility/local-tone.js';
import { loadAudio, playMisskeySfxFile, soundsTypes, getSoundDuration } from '@/utility/sound.js';
import { selectFile } from '@/utility/drive.js';

const props = defineProps<{
	def: SoundStore;
}>();

const emit = defineEmits<{
	(ev: 'update', result: { type: SoundType; fileId?: string; fileUrl?: string; volume: number; }): void;
}>();

const {
	model: type,
	def: typeDef,
} = useMkSelect({
	items: soundsTypes.map((x) => ({
		label: getSoundTypeName(x),
		value: x,
	})),
	initialValue: props.def.type,
});
const fileId = ref('fileId' in props.def ? props.def.fileId : undefined);
const fileUrl = ref('fileUrl' in props.def ? props.def.fileUrl : undefined);
const fileName = ref<string>('');
const driveFileError = ref(false);
const hasChanged = ref(false);
const volume = ref(props.def.volume);

const picker = ref<HTMLInputElement>();
const busy = ref(false);
let pending: File | undefined;
let preview: string | undefined;

function clearPreview() {
	if (preview) URL.revokeObjectURL(preview);
	pending = undefined;
	preview = undefined;
}

onBeforeUnmount(clearPreview);

async function chooseLocal() {
	const file = picker.value?.files?.[0];
	if (!file || busy.value) return;
	picker.value!.value = '';
	busy.value = true;
	const url = URL.createObjectURL(file);
	try {
		if (!file.type.startsWith('audio/') || file.size > 1024 * 1024) throw new Error();
		const audio = await loadAudio(url, { useCache: false });
		if (!audio || audio.duration > 10) throw new Error();
		clearPreview();
		preview = url;
		pending = file;
		type.value = '_driveFile_';
		fileUrl.value = url;
		fileId.value = url;
		fileName.value = file.name;
		driveFileError.value = false;
		hasChanged.value = true;
	} catch {
		URL.revokeObjectURL(url);
		os.alert({ type: 'warning', title: i18n.ts._soundSettings.driveFileTypeWarn, text: i18n.ts._mediaManager.soundHint });
	} finally {
		busy.value = false;
	}
}

if (type.value === '_driveFile_' && fileUrl.value?.startsWith('local-tone:')) {
	try {
		fileName.value = (await readTone(fileUrl.value)).name;
	} catch {
		driveFileError.value = true;
	}
} else if (type.value === '_driveFile_' && fileId.value) {
	await misskeyApi('drive/files/show', {
		fileId: fileId.value,
	}).then((res) => {
		fileName.value = res.name;
	}).catch((res) => {
		driveFileError.value = true;
	});
}

function getSoundTypeName(f: SoundType): string {
	switch (f) {
		case 'syuilo/waon':
			return i18n.ts._communityPreferences.chord;
		case 'syuilo/n-ea':
			return i18n.ts._communityPreferences.pair;
		case null:
			return i18n.ts.none;
		case '_driveFile_':
			return i18n.ts._mediaManager.custom;
		default:
			return f;
	}
}

const friendlyFileName = computed<string>(() => {
	if (fileName.value) {
		return fileName.value;
	}
	if (fileUrl.value) {
		return fileUrl.value;
	}

	return i18n.ts._soundSettings.driveFileWarn;
});

function selectSound(ev: PointerEvent) {
	selectFile({
		existingOnly: true,
		anchorElement: ev.currentTarget ?? ev.target,
		multiple: false,
		label: i18n.ts._soundSettings.driveFile,
	}).then(async (file) => {
		if (!file.type.startsWith('audio')) {
			os.alert({
				type: 'warning',
				title: i18n.ts._soundSettings.driveFileTypeWarn,
				text: i18n.ts._soundSettings.driveFileTypeWarnDescription,
			});
			return;
		}
		const duration = await getSoundDuration(file.url);
		if (duration >= 2000) {
			const { canceled } = await os.confirm({
				type: 'warning',
				title: i18n.ts._soundSettings.driveFileDurationWarn,
				text: i18n.ts._soundSettings.driveFileDurationWarnDescription,
				okText: i18n.ts.continue,
				cancelText: i18n.ts.cancel,
			});
			if (canceled) return;
		}

		clearPreview();
		fileUrl.value = file.url;
		fileName.value = file.name;
		fileId.value = file.id;
		driveFileError.value = false;
		hasChanged.value = true;
	});
}

watch([type, volume], ([typeTo, volumeTo], [typeFrom, volumeFrom]) => {
	if (typeFrom !== typeTo && typeTo !== '_driveFile_') {
		clearPreview();
		fileUrl.value = undefined;
		fileName.value = '';
		fileId.value = undefined;
		driveFileError.value = false;
	}
	hasChanged.value = true;
});

function listen() {
	if (type.value === '_driveFile_' && (!fileUrl.value || !fileId.value)) {
		os.alert({
			type: 'warning',
			text: i18n.ts._soundSettings.driveFileWarn,
		});
		return;
	}

	playMisskeySfxFile(type.value === '_driveFile_' ? {
		type: '_driveFile_',
		fileId: fileId.value as string,
		fileUrl: fileUrl.value as string,
		volume: volume.value,
	} : {
		type: type.value,
		volume: volume.value,
	});
}

async function save() {
	if (busy.value) return;
	if (hasChanged.value === false || driveFileError.value === true) {
		return;
	}

	if (type.value === '_driveFile_' && !fileUrl.value) {
		os.alert({
			type: 'warning',
			text: i18n.ts._soundSettings.driveFileWarn,
		});
		return;
	}

	if (type.value !== '_driveFile_') {
		fileUrl.value = undefined;
		fileName.value = '';
		fileId.value = undefined;
	}

	if (pending) {
		busy.value = true;
		try {
			const marker = await storeTone(pending);
			fileId.value = marker;
			fileUrl.value = marker;
			clearPreview();
		} catch {
			os.alert({ type: 'error', text: i18n.ts.error });
			return;
		} finally {
			busy.value = false;
		}
	}

	emit('update', {
		type: type.value,
		fileId: fileId.value,
		fileUrl: fileUrl.value,
		volume: volume.value,
	});

	os.success();
}
</script>

<style module>
.fileSelectorRoot {
	display: flex;
	align-items: center;
	gap: 8px;
}

.fileErrorRoot {
	flex-grow: 1;
	min-width: 0;
	font-weight: 700;
	color: var(--MI_THEME-error);
}

.fileSelectorButton {
	flex-shrink: 0;
}

.fileNotSelected {
	font-weight: 700;
	color: var(--MI_THEME-infoWarnFg);
}
</style>
