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
	<div v-else :class="[ui.form, ui.article]" :inert="busy">
		<div v-if="!readonly" :class="ui.meta">
			<span>{{ i18n.ts._creator.publicArticle }}</span>
			<span v-if="status" role="status">{{ status === 'saved' ? i18n.ts._creator.session : i18n.ts._communityContent.failed }}</span>
		</div>
		<label :class="ui.field">
			{{ i18n.ts.title }}
			<input v-model="title" :readonly="readonly"/>
		</label>
		<template v-if="!advanced && simple">
			<div :class="ui.meta">
				<strong>{{ i18n.ts._creator.body }}</strong>
				<span>{{ i18n.ts._creator.paragraph }} {{ stats.paragraphs }} · {{ i18n.ts.textCount }} {{ stats.length }}</span>
			</div>
			<div v-for="(block, index) in content" :key="block.id" :class="ui.block">
				<label v-if="block.type === 'text'" :class="ui.field">
					<textarea v-model="block.text" :aria-label="i18n.ts._creator.body + ' ' + (index + 1)" :readonly="readonly" :rows="content.length === 1 ? 11 : 4"></textarea>
				</label>
				<div v-else-if="block.type === 'image'" :class="ui.figure">
					<MkDriveFileThumbnail v-if="block.fileId && images[block.fileId] && !images[block.fileId].isSensitive" :file="images[block.fileId]" fit="contain"/>
					<i v-else class="ti" :class="block.fileId && images[block.fileId]?.isSensitive ? 'ti-eye-off' : 'ti-photo-off'" :aria-label="i18n.ts._creator.picture"></i>
				</div>
				<div v-if="!readonly && (content.length > 1 || block.type === 'image')" :class="ui.controls">
					<span>{{ index + 1 }} / {{ content.length }}</span>
					<button class="_button" :aria-label="i18n.ts._reviewUi.moveUp" :disabled="!index" @click="content = moveItem(content, index, index - 1)"><i class="ti ti-arrow-up" aria-hidden="true"></i></button>
					<button class="_button" :aria-label="i18n.ts._reviewUi.moveDown" :disabled="index === content.length - 1" @click="content = moveItem(content, index, index + 1)"><i class="ti ti-arrow-down" aria-hidden="true"></i></button>
					<button class="_button" :aria-label="i18n.ts.remove" @click="removeBlock(block)"><i class="ti ti-trash" aria-hidden="true"></i></button>
				</div>
			</div>
		</template>
		<div v-else class="_gaps_m">
			<XBlocks v-model="content"/>
			<MkButton v-if="!readonly" rounded @click="add"><i class="ti ti-plus"></i> {{ i18n.ts._pages.chooseBlock }}</MkButton>
		</div>
		<div v-if="!readonly" :class="ui.tools">
			<button v-if="simple && !advanced" class="_button" @click="content.push({ type: 'text', text: '', id: genId() })"><i class="ti ti-text-plus" aria-hidden="true"></i>{{ i18n.ts._creator.addText }}</button>
			<button class="_button" @click="addImage"><i class="ti ti-photo-plus" aria-hidden="true"></i>{{ i18n.ts._creator.picture }}</button>
		</div>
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
				<div v-else>
					<img v-if="eyeCatchingImage" :src="eyeCatchingImage.url" :alt="eyeCatchingImage.name" style="max-width: 100%;"/>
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
import { moveItem, useCreatorSession } from '../creator-session.js';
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

const simple = computed(() => content.value.every(block => block.type === 'text' || block.type === 'image'));
const stats = computed(() => {
	const text = content.value.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n');
	return { paragraphs: text.split(/\n+/).filter(line => line.trim()).length, length: Array.from(text.replace(/\s/g, '')).length };
});

const { status, clear } = useCreatorSession(props.initPageId || props.initPageName ? undefined : $i?.id, 'article', () => {
	if (pageId.value || (!title.value && !summary.value && !eyeCatchingImageId.value && content.value.every(b => b.type === 'text' && !b.text))) return null;
	return {
		title: title.value, name: name.value, summary: summary.value, content: content.value,
		align: alignCenter.value, font: font.value, hide: hideTitleWhenPinned.value, cover: eyeCatchingImageId.value,
	};
}, draft => {
	if (!Array.isArray(draft.content) || typeof draft.title !== 'string') throw new Error();
	title.value = draft.title;
	name.value = draft.name;
	summary.value = draft.summary;
	content.value = draft.content;
	alignCenter.value = draft.align;
	font.value = draft.font;
	hideTitleWhenPinned.value = draft.hide;
	eyeCatchingImageId.value = draft.cover;
});

async function removeBlock(block: Misskey.entities.PageBlock) {
	if (block.type === 'text' && block.text.trim() && (await os.confirm({ type: 'warning', text: i18n.ts.deleteConfirm })).canceled) return;
	content.value = content.value.filter(item => item.id !== block.id);
	if (!content.value.length) content.value.push({ id: genId(), type: 'text', text: '' });
}

async function addImage(ev: PointerEvent) {
	const files = await selectFile({ anchorElement: ev.currentTarget, multiple: true });
	if (files.some(file => !file.type.startsWith('image/'))) {
		await os.alert({ type: 'error', text: i18n.ts._creator.images });
		return;
	}
	for (const file of files) {
		images.value[file.id] = file;
		content.value.push({ type: 'image', id: genId(), fileId: file.id });
	}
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

watch(eyeCatchingImageId, async id => {
	eyeCatchingImage.value = null;
	if (!id) return;
	try {
		const file = await misskeyApi('drive/files/show', { fileId: id });
		if (eyeCatchingImageId.value === id) eyeCatchingImage.value = file;
	} catch {
		if (eyeCatchingImageId.value === id) settings.value = true;
	}
}, { immediate: true });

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
	if (!title.value.trim() || !name.value.trim()) {
		await os.alert({ type: 'warning', text: i18n.ts._gridComponent._error.requiredValue + ' · ' + (!title.value.trim() ? i18n.ts.title : i18n.ts._pages.url) });
		return;
	}
	busy.value = true;
	try {
		await persist();
		clear();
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
	} else if (status.value === 'saved') {
		void restorePictures();
	} else {
		content.value = [{ id: genId(), type: 'text', text: '' }];
	}
}

async function restorePictures() {
	const pending = new Set<string>();
	for (const block of content.value) {
		if (block.type !== 'image' || !block.fileId || images.value[block.fileId]) continue;
		pending.add(block.fileId);
	}
	for (const id of pending) {
		try {
			images.value[id] = await misskeyApi('drive/files/show', { fileId: id });
		} catch {
			// Keep the block for retry in preview.
		}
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
		simple.value ? { text: advanced.value ? i18n.ts._creator.body : i18n.ts._creator.blocks, icon: 'ti ti-layout', action: () => {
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
