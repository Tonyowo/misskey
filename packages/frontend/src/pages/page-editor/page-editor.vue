<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions">
	<MkLoading v-if="loading"/>
	<MkError v-else-if="failed" @retry="load"/>
	<div v-else-if="preview" :class="ui.form">
		<h1>{{ preview.title }}</h1>
		<XPage :page="preview"/>
		<div class="_buttons">
			<MkButton @click="preview = null">{{ i18n.ts.edit }}</MkButton>
			<MkButton v-if="!readonly" primary rounded :disabled="busy" @click="save">{{ i18n.ts.save }}</MkButton>
		</div>
	</div>
	<div v-else :class="ui.form">
		<label :class="ui.field">
			{{ i18n.ts.title }}
			<input v-model="title" :readonly="readonly"/>
		</label>
		<template v-if="!advanced && firstText">
			<label :class="ui.field">
				{{ i18n.ts._creator.body }}
				<textarea v-model="firstText.text" :readonly="readonly" rows="3"></textarea>
			</label>
			<div v-if="content.length > 1" :class="ui.grid">
				<button v-for="block in content.slice(1)" :key="block.id" class="_button" :class="ui.tile" :aria-label="i18n.ts._creator.blocks" @click="advanced = true">
					<MkDriveFileThumbnail v-if="block.type === 'image' && block.fileId && images[block.fileId]" :file="images[block.fileId]" fit="cover"/>
					<i v-else class="ti ti-photo"></i>
				</button>
			</div>
		</template>
		<div v-else class="_gaps_m">
			<XBlocks v-model="content"/>
			<MkButton v-if="!readonly" rounded @click="add"><i class="ti ti-plus"></i> {{ i18n.ts._pages.chooseBlock }}</MkButton>
		</div>
		<button v-if="!readonly" class="_button" :class="ui.row" @click="addImage">
			<i class="ti ti-photo"></i>{{ i18n.ts._creator.picture }}<i class="ti ti-chevron-right"></i>
		</button>
		<div v-if="settings" class="_gaps_m">
			<MkInput v-model="summary">
				<template #label>{{ i18n.ts._pages.summary }}</template>
			</MkInput>

			<MkInput v-model="name">
				<template #prefix>{{ url }}/@{{ author?.username ?? '???' }}/pages/</template>
				<template #label>{{ i18n.ts._pages.url }}</template>
			</MkInput>

			<MkSwitch v-model="alignCenter">{{ i18n.ts._pages.alignCenter }}</MkSwitch>

			<MkSelect v-model="font" :items="fontDef">
				<template #label>{{ i18n.ts._pages.font }}</template>
			</MkSelect>

			<MkSwitch v-model="hideTitleWhenPinned">{{ i18n.ts._pages.hideTitleWhenPinned }}</MkSwitch>

			<div class="eyeCatch">
				<MkButton v-if="eyeCatchingImageId == null && !readonly" @click="setEyeCatchingImage"><i class="ti ti-plus"></i> {{ i18n.ts._pages.eyeCatchingImageSet }}</MkButton>
				<div v-else-if="eyeCatchingImage">
					<img :src="eyeCatchingImage.url" :alt="eyeCatchingImage.name" style="max-width: 100%;"/>
					<MkButton v-if="!readonly" @click="removeEyeCatchingImage()"><i class="ti ti-trash"></i> {{ i18n.ts._pages.eyeCatchingImageRemove }}</MkButton>
				</div>
			</div>
		</div>
		<button class="_button" :class="ui.submit" :disabled="busy" @click="showPreview">{{ i18n.ts._creator.preview }}</button>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, provide, watch, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { url } from '@@/js/config.js';
import ui from '../creator.module.scss';
import XBlocks from './page-editor.blocks.vue';
import XPage from '@/components/page/page.vue';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import { genId } from '@/utility/id.js';
import MkButton from '@/components/MkButton.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInput from '@/components/MkInput.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { selectFile } from '@/utility/drive.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { $i } from '@/i.js';
import { mainRouter } from '@/router.js';
import { useMkSelect } from '@/composables/use-mkselect.js';
import { getPageBlockList } from '@/pages/page-editor/common.js';

const props = defineProps<{
	initPageId?: string;
	initPageName?: string;
	initUser?: string;
}>();

const loading = ref(true);
const failed = ref(false);
const busy = ref(false);
const settings = ref(false);
const advanced = ref(false);
const preview = ref<Misskey.entities.Page | null>(null);
const images = ref<Record<string, Misskey.entities.DriveFile>>({});
const author = ref<Misskey.entities.User | null>($i);
const readonly = ref(false);
const page = ref<Misskey.entities.Page | null>(null);
const pageId = ref<string | null>(null);
const currentName = ref<string | null>(null);
const title = ref('');
const summary = ref<string | null>(null);
const name = ref(Date.now().toString());
const eyeCatchingImage = ref<Misskey.entities.DriveFile | null>(null);
const eyeCatchingImageId = ref<string | null>(null);
const {
	model: font,
	def: fontDef,
} = useMkSelect({
	items: [
		{ label: i18n.ts._pages.fontSansSerif, value: 'sans-serif' },
		{ label: i18n.ts._pages.fontSerif, value: 'serif' },
	],
	initialValue: 'sans-serif',
});
const content = ref<Misskey.entities.Page['content']>([]);
const alignCenter = ref(false);
const hideTitleWhenPinned = ref(false);

provide('readonly', Boolean(props.initPageName && props.initUser));

const firstText = computed(() => {
	const first = content.value[0];
	return first?.type === 'text' && content.value.slice(1).every(block => block.type === 'image') ? first : null;
});

async function addImage(ev: PointerEvent) {
	const file = await selectFile({ anchorElement: ev.currentTarget, multiple: false });
	if (!file.type.startsWith('image/')) {
		await os.alert({ type: 'error', text: i18n.ts._creator.images });
		return;
	}
	images.value[file.id] = file;
	content.value.push({ type: 'image', id: genId(), fileId: file.id });
}

async function showPreview() {
	if (busy.value || !author.value) return;
	busy.value = true;
	try {
		const ids = new Set<string>();

		function collect(blocks: Misskey.entities.PageBlock[]) {
			for (const block of blocks) {
				if (block.type === 'image' && block.fileId) ids.add(block.fileId);
				if (block.type === 'section') collect(block.children);
			}
		}

		collect(content.value);
		const attachedFiles = await Promise.all(Array.from(ids, id => images.value[id] ?? misskeyApi('drive/files/show', { fileId: id })));
		const now = new Date().toISOString();
		preview.value = {
			id: pageId.value ?? '', createdAt: page.value?.createdAt ?? now, updatedAt: now,
			user: author.value, userId: author.value.id, likedCount: page.value?.likedCount ?? 0,
			title: title.value, name: name.value, summary: summary.value, content: content.value,
			font: font.value, alignCenter: alignCenter.value, hideTitleWhenPinned: hideTitleWhenPinned.value,
			eyeCatchingImageId: eyeCatchingImageId.value, eyeCatchingImage: eyeCatchingImage.value,
			script: '', variables: [], attachedFiles,
		};
	} catch (err) {
		os.alert({ type: 'error', text: String(err) });
	} finally {
		busy.value = false;
	}
}

watch(eyeCatchingImageId, async () => {
	if (eyeCatchingImageId.value == null) {
		eyeCatchingImage.value = null;
	} else {
		eyeCatchingImage.value = await misskeyApi('drive/files/show', {
			fileId: eyeCatchingImageId.value,
		});
	}
});

function getSaveOptions(): Misskey.entities.PagesCreateRequest {
	return {
		title: title.value.trim(),
		name: name.value.trim(),
		summary: summary.value,
		font: font.value,
		script: page.value?.script ?? '',
		hideTitleWhenPinned: hideTitleWhenPinned.value,
		alignCenter: alignCenter.value,
		content: content.value,
		variables: page.value?.variables ?? [],
		eyeCatchingImageId: eyeCatchingImageId.value,
	};
}

async function save() {
	if (busy.value || readonly.value) return;
	busy.value = true;
	try {
		await persist();
		preview.value = null;
	} finally {
		busy.value = false;
	}
}

async function persist() {
	const options = getSaveOptions();

	if (pageId.value) {
		const updateOptions: Misskey.entities.PagesUpdateRequest = {
			pageId: pageId.value,
			...options,
		};

		await os.apiWithDialog('pages/update', updateOptions, undefined, {
			'2298a392-d4a1-44c5-9ebb-ac1aeaa5a9ab': {
				title: i18n.ts.somethingHappened,
				text: i18n.ts._pages.nameAlreadyExists,
			},
		});

		currentName.value = name.value.trim();
	} else {
		const created = await os.apiWithDialog('pages/create', options, undefined, {
			'4650348e-301c-499a-83c9-6aa988c66bc1': {
				title: i18n.ts.somethingHappened,
				text: i18n.ts._pages.nameAlreadyExists,
			},
		});

		pageId.value = created.id;
		currentName.value = name.value.trim();
		mainRouter.replace('/pages/edit/:initPageId', {
			params: {
				initPageId: pageId.value,
			},
		});
	}
}

async function del() {
	if (!pageId.value) return;

	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.delete,
		text: i18n.tsx.removeAreYouSure({ x: title.value.trim() }),
	});

	if (canceled) return;

	await os.apiWithDialog('pages/delete', {
		pageId: pageId.value,
	});

	mainRouter.replace('/pages');
}

async function duplicate() {
	title.value = title.value + ' - copy';
	name.value = name.value + '-copy';

	const created = await os.apiWithDialog('pages/create', getSaveOptions(), undefined, {
		'4650348e-301c-499a-83c9-6aa988c66bc1': {
			title: i18n.ts.somethingHappened,
			text: i18n.ts._pages.nameAlreadyExists,
		},
	});

	pageId.value = created.id;
	currentName.value = name.value.trim();

	mainRouter.push('/pages/edit/:initPageId', {
		params: {
			initPageId: pageId.value,
		},
	});
}

async function add() {
	const { canceled, result: type } = await os.select({
		title: i18n.ts._pages.chooseBlock,
		items: getPageBlockList(),
	});
	if (canceled || type == null) return;

	const id = genId();

	// TODO: page-editor.el.section.vueのと共通化
	if (type === 'text') {
		content.value.push({
			id,
			type,
			text: '',
		});
	} else if (type === 'section') {
		content.value.push({
			id,
			type,
			title: '',
			children: [],
		});
	} else if (type === 'image') {
		content.value.push({
			id,
			type,
			fileId: null,
		});
	} else if (type === 'note') {
		content.value.push({
			id,
			type,
			detailed: false,
			note: null,
		});
	}
}

function setEyeCatchingImage(ev: PointerEvent) {
	selectFile({
		anchorElement: ev.currentTarget ?? ev.target,
		multiple: false,
	}).then(file => {
		eyeCatchingImageId.value = file.id;
	});
}

function removeEyeCatchingImage() {
	eyeCatchingImageId.value = null;
}

async function init() {
	if (props.initPageId) {
		page.value = await misskeyApi('pages/show', {
			pageId: props.initPageId,
		});
	} else if (props.initPageName && props.initUser) {
		page.value = await misskeyApi('pages/show', {
			name: props.initPageName,
			username: props.initUser,
		});
		readonly.value = true;
	}

	if (page.value) {
		author.value = page.value.user;
		pageId.value = page.value.id;
		title.value = page.value.title;
		name.value = page.value.name;
		currentName.value = page.value.name;
		summary.value = page.value.summary;
		font.value = page.value.font;
		hideTitleWhenPinned.value = page.value.hideTitleWhenPinned;
		alignCenter.value = page.value.alignCenter;
		content.value = page.value.content;
		for (const file of page.value.attachedFiles) images.value[file.id] = file;
		eyeCatchingImageId.value = page.value.eyeCatchingImageId;
	} else {
		const id = genId();
		content.value = [{
			id,
			type: 'text',
			text: '',
		}];
	}
}

async function load() {
	loading.value = true;
	try {
		await init();
		failed.value = false;
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

load();

function more(ev: PointerEvent) {
	os.popupMenu([
		!readonly.value ? { text: i18n.ts.save, icon: 'ti ti-device-floppy', action: save } : null,
		{ text: i18n.ts._pages.pageSetting, icon: 'ti ti-settings', action: () => {
			preview.value = null;
			settings.value = !settings.value;
		} },
		firstText.value ? { text: advanced.value ? i18n.ts._creator.body : i18n.ts._creator.blocks, icon: 'ti ti-layout', action: () => {
			preview.value = null;
			advanced.value = !advanced.value;
		} } : null,
		pageId.value && author.value ? { type: 'link', text: i18n.ts._pages.viewPage, to: `/@${author.value.username}/pages/${currentName.value}` } : null,
		pageId.value ? { text: i18n.ts.duplicate, icon: 'ti ti-copy', action: duplicate } : null,
		pageId.value && !readonly.value ? { text: i18n.ts.delete, icon: 'ti ti-trash', danger: true, action: del } : null,
	], ev.currentTarget);
}

const headerActions = computed(() => [{
	icon: 'ti ti-dots', text: i18n.ts.more, handler: more, disabled: busy.value || loading.value || failed.value,
}]);

definePage(() => ({
	title: readonly.value ? i18n.ts._pages.readPage : preview.value ? i18n.ts._creator.preview : i18n.ts._creator.article,
	icon: 'ti ti-pencil',
}));
</script>
