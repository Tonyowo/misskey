<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkLoading v-if="fetching"/>
<div v-else-if="file" :class="ui.form">
	<div :class="[$style.hero, { [$style.image]: isImage }]">
		<MkMediaList :mediaList="[file]" :user="file.user"/>
		<div :class="$style.info">
			<small>{{ file.type.split('/').pop()?.toUpperCase() }} · {{ bytes(file.size) }}</small>
			<button class="_button" :aria-label="i18n.ts.renameFile" @click="rename">{{ file.name }} <i class="ti ti-pencil"></i></button>
			<MkTime :time="file.createdAt" mode="absolute"/>
		</div>
	</div>
	<div :class="ui.field">
		{{ isImage ? i18n.ts._creator.caption : i18n.ts.description }}
		<button class="_button" :class="ui.caption" :aria-label="i18n.ts.describeFile" @click="describe">{{ file.comment || i18n.ts.describeFile }}</button>
	</div>
	<div>
		<div :class="ui.row">
			<MkSwitch trailing :ariaLabel="i18n.ts.markAsSensitive" :modelValue="file.isSensitive" :disabled="updating" @update:modelValue="toggleSensitive">{{ i18n.ts.markAsSensitive }}</MkSwitch>
		</div>
		<button v-if="canEditImage(file)" class="_button" :class="ui.row" @click="editDriveImage(file, openCopy)">
			<i class="ti ti-photo"></i>{{ i18n.ts._creator.edit }}<i class="ti ti-chevron-right"></i>
		</button>
		<button class="_button" :class="ui.row" :title="folderHierarchy.join(' / ')" @click="move">
			<i class="ti ti-folder"></i>{{ i18n.ts._creator.move }}<i class="ti ti-chevron-right"></i>
		</button>
		<button class="_button" :class="ui.row" @click="emit('notes')">
			<i class="ti ti-file-text"></i>{{ i18n.ts._creator.attached }}<i class="ti ti-chevron-right"></i>
		</button>
	</div>
	<button class="_button" :class="ui.submit" @click="finish">{{ i18n.ts.done }}</button>
	<details>
		<summary>{{ i18n.ts.more }}</summary>
		<div class="_gaps_s">
			<MkInfo>{{ i18n.ts._fileViewer.thisPageCanBeSeenFromTheAuthor }}</MkInfo>
			<MkKeyValue>
				<template #key>{{ i18n.ts.folder }}</template>
				<template #value>{{ folderHierarchy.join(' / ') }}</template>
			</MkKeyValue>
			<MkKeyValue>
				<template #key>{{ i18n.ts._fileViewer.type }}</template>
				<template #value>{{ file.type }}</template>
			</MkKeyValue>
			<MkKeyValue :copy="file.url">
				<template #key>URL</template>
				<template #value>{{ file.url }}</template>
			</MkKeyValue>
			<button class="_button" :class="ui.row" @click="postThis"><i class="ti ti-pencil"></i>{{ i18n.ts.createNoteFromTheFile }}</button>
			<a :class="ui.row" :href="file.url" :download="file.name"><i class="ti ti-download"></i>{{ i18n.ts.download }}</a>
			<button class="_button" :class="ui.row" @click="deleteFile"><i class="ti ti-trash"></i>{{ i18n.ts.delete }}</button>
		</div>
	</details>
</div>
<MkResult v-else type="empty"/>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import * as Misskey from 'misskey-js';
import ui from './creator.module.scss';
import MkSwitch from '@/components/MkSwitch.vue';
import { canEditImage, editDriveImage } from '@/utility/edit-drive-image.js';
import MkInfo from '@/components/MkInfo.vue';
import MkMediaList from '@/components/MkMediaList.vue';
import MkKeyValue from '@/components/MkKeyValue.vue';
import bytes from '@/filters/bytes.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useRouter } from '@/router.js';
import { selectDriveFolder } from '@/utility/drive.js';
import { globalEvents } from '@/events.js';

const router = useRouter();

const props = defineProps<{
	fileId: string;
}>();

const emit = defineEmits<{ (ev: 'notes'): void }>();
const fetching = ref(true);
const updating = ref(false);

function openCopy(copy: Misskey.entities.DriveFile) {
	router.push('/my/drive/file/:fileId', { params: { fileId: copy.id } });
}

function finish() {
	if (file.value?.folderId) {
		router.replace('/my/drive/folder/:folder', { params: { folder: file.value.folderId } });
	} else {
		router.replace('/my/drive');
	}
}

const file = ref<Misskey.entities.DriveFile>();
const folderHierarchy = computed(() => {
	if (!file.value) return [i18n.ts.drive];
	const folderNames = [i18n.ts.drive];

	function get(folder: Misskey.entities.DriveFolder) {
		if (folder.parent) get(folder.parent);
		folderNames.push(folder.name);
	}

	if (file.value.folder) get(file.value.folder);
	return folderNames;
});
const isImage = computed(() => file.value?.type.startsWith('image/'));

async function _fetch_() {
	fetching.value = true;

	file.value = await misskeyApi('drive/files/show', {
		fileId: props.fileId,
	}).catch((err) => {
		console.error(err);
		return undefined;
	});

	fetching.value = false;
}

function postThis() {
	if (file.value == null) return;

	os.post({
		initialFiles: [file.value],
		instant: true,
	});
}

function move() {
	if (file.value == null) return;

	const f = file.value;

	selectDriveFolder(null).then(({ canceled, folders }) => {
		if (canceled) return;
		os.apiWithDialog('drive/files/update', {
			fileId: f.id,
			folderId: folders[0] ? folders[0].id : null,
		}).then(async () => {
			await _fetch_();
			if (file.value) globalEvents.emit('driveFilesUpdated', [file.value]);
		});
	});
}

async function toggleSensitive() {
	if (!file.value || updating.value) return;
	updating.value = true;
	try {
		const updated = await os.apiWithDialog('drive/files/update', {
			fileId: file.value.id,
			isSensitive: !file.value.isSensitive,
		});
		file.value = updated;
		globalEvents.emit('driveFilesUpdated', [updated]);
	} finally {
		updating.value = false;
	}
}

function rename() {
	if (file.value == null) return;

	const f = file.value;

	os.inputText({
		title: i18n.ts.renameFile,
		placeholder: i18n.ts.inputNewFileName,
		default: file.value.name,
	}).then(({ canceled, result: name }) => {
		if (canceled) return;
		os.apiWithDialog('drive/files/update', {
			fileId: f.id,
			name: name,
		}).then(async () => {
			await _fetch_();
			if (file.value) globalEvents.emit('driveFilesUpdated', [file.value]);
		});
	});
}

async function describe() {
	if (file.value == null) return;

	const f = file.value;

	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkFileCaptionEditWindow.vue').then(x => x.default), {
		default: file.value.comment ?? '',
		file: file.value,
	}, {
		done: caption => {
			os.apiWithDialog('drive/files/update', {
				fileId: f.id,
				comment: caption.length === 0 ? null : caption,
			}).then(async () => {
				await _fetch_();
				if (file.value) globalEvents.emit('driveFilesUpdated', [file.value]);
			});
		},
		closed: () => dispose(),
	});
}

async function deleteFile() {
	if (file.value == null) return;

	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.delete,
		text: i18n.tsx.driveFileDeleteConfirm({ name: file.value.name }),
	});
	if (canceled) return;

	await os.apiWithDialog('drive/files/delete', {
		fileId: file.value.id,
	});

	globalEvents.emit('driveFilesDeleted', [file.value]);

	router.replace('/my/drive');
}

onMounted(_fetch_);
</script>

<style lang="scss" module>
.hero {
	border-radius: 16px;
	overflow: hidden;
	background: var(--MI_THEME-bg);
}

.image [data-media-layout="single"] {
	width: 100% !important;
	height: auto;
	grid-template-rows: minmax(0, 1fr) !important;
	aspect-ratio: 1.96 !important;
	border-radius: 0;

	> * { border-radius: 0; }
	img, canvas { object-fit: cover; }
}

.info {
	display: grid;
	gap: 7px;
	padding: 15px;

	small { color: var(--MI_THEME-accent); }
	button { font-size: 1.17rem; font-weight: 700; text-align: start; overflow-wrap: anywhere; }
	button i { font-size: .8em; }
}
</style>
