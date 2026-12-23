<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions">
	<div :class="[ui.form, $style.editor]" :inert="saving">
		<small>{{ labels.notice }}</small>
		<label :class="ui.field">
			{{ i18n.ts._creator.title }}
			<input v-model="title" maxlength="256"/>
		</label>
		<div :class="ui.meta">
			<span>{{ i18n.ts._creator.order }}</span>
			<span>{{ files.length }} / 32</span>
		</div>
		<div :class="ui.grid">
			<button v-for="(file, index) in files" :key="file.id" class="_button" :class="ui.tile" :aria-label="(file.id === cover ? i18n.ts._creator.cover : index + 1) + ' · ' + file.name" @click="options($event, file)">
				<MkDriveFileThumbnail :file="file" fit="cover" :highlightWhenSensitive="true"/>
				<span :class="ui.badge">{{ file.id === cover ? i18n.ts._creator.cover : index + 1 }}</span>
			</button>
			<button v-if="files.length < 32" class="_button" :class="[ui.tile, ui.addTile]" :aria-label="i18n.ts.attachFile" @click="chooseFile($event.currentTarget)"><i class="ti ti-plus" :class="$style.plus"></i></button>
		</div>
		<label :class="ui.field">
			{{ i18n.ts._creator.intro }}
			<textarea v-model="description" maxlength="2048" rows="3"></textarea>
		</label>
		<div>
			<div :class="$style.pair">
				<label :class="ui.field">{{ labels.kind }}
					<select v-model="kind"><option v-for="item in kinds" :key="item" :value="item">{{ item === 'art' ? labels.illustration : labels[item] }}</option></select>
				</label>
				<label :class="ui.field">{{ labels.rights }}
					<select v-model="rights">
						<option value="">{{ labels.choose }}</option>
						<option v-for="item in declarations" :key="item" :value="item">{{ labels[item] }}</option>
					</select>
				</label>
				<label v-if="works.length || work" :class="ui.field">{{ labels.work }}
					<select v-model="work" @change="character = ''">
						<option value="">{{ i18n.ts.none }}</option>
						<option v-if="work && !selected" :value="work">{{ work }}</option>
						<option v-for="item in works" :key="item.tag" :value="workTags(item)[0]">{{ item.tag }}</option>
					</select>
				</label>
				<label v-if="selected?.characters.length || character" :class="ui.field">{{ labels.character }}
					<select v-model="character">
						<option value="">{{ i18n.ts.none }}</option>
						<option v-if="character && !characters.includes(character)" :value="character">{{ character }}</option>
						<option v-for="(name, i) in selected?.characters" :key="name" :value="characters[i]">{{ name }}</option>
					</select>
				</label>
			</div>
			<label v-if="rights === 'repost' || rights === 'fan' || credit" :class="ui.field">{{ labels.credit }}
				<input v-model="credit" maxlength="160" :required="rights === 'repost'"/>
			</label>
			<div :class="$style.series">
				<label :class="ui.field">{{ labels.series }}
					<input v-model="series" maxlength="60" list="gallery-series"/>
					<datalist id="gallery-series"><option v-for="name in suggestions" :key="name" :value="name"></option></datalist>
				</label>
				<label v-if="series.trim()" :class="ui.field">{{ labels.seriesOrder }}
					<input v-model="seriesOrder" type="number" inputmode="numeric" min="1" max="9999" step="1" :aria-invalid="!validOrder"/>
				</label>
			</div>
			<small v-if="series.trim()">{{ labels.sortHint }}</small>
			<div :class="ui.row"><MkSwitch v-model="pinned" trailing :ariaLabel="labels.pin">{{ labels.pin }}</MkSwitch></div>
			<div :class="ui.row"><MkSwitch v-model="showcase" trailing :ariaLabel="labels.showcase">{{ labels.showcase }}</MkSwitch></div>
			<small>{{ labels.showcaseHint }}</small>
			<div :class="ui.row"><MkSwitch v-model="spoiler" trailing :ariaLabel="labels.spoiler">{{ labels.spoiler }}</MkSwitch></div>
			<div :class="ui.row"><MkSwitch v-model="isSensitive" trailing :ariaLabel="i18n.ts.markAsSensitive">{{ i18n.ts.markAsSensitive }}</MkSwitch></div>
			<button v-if="editable.length" class="_button" :class="ui.row" @click="pick($event, editable, edit)">
				<i class="ti ti-photo"></i>{{ i18n.ts._creator.edit }}<i class="ti ti-chevron-right"></i>
			</button>
			<button v-if="files.length" class="_button" :class="ui.row" @click="pick($event, files, move)">
				<i class="ti ti-folder"></i>{{ i18n.ts._creator.move }}<i class="ti ti-chevron-right"></i>
			</button>
		</div>
		<small v-if="status" role="status">{{ status === 'saved' ? i18n.ts._creator.session : i18n.ts._communityContent.failed }}</small>
		<button class="_button" :class="ui.submit" :disabled="!ready" @click="save">{{ post ? i18n.ts._creator.save : i18n.ts._creator.publish }}</button>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { moveItem, useCreatorSession } from '../creator-session.js';
import { $i } from '@/i.js';
import ui from '../creator.module.scss';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import { canEditImage, editDriveImage } from '@/utility/edit-drive-image.js';
import { globalEvents } from '@/events.js';
import MkSwitch from '@/components/MkSwitch.vue';
import { selectFile, selectDriveFolder } from '@/utility/drive.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { instance } from '@/instance.js';
import { workTags } from '@/utility/interest-directory.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const router = useRouter();

const props = defineProps<{
	post: Misskey.entities.GalleryPost | null;
}>();

const files = ref(props.post?.files ?? []);
const description = ref(props.post?.description ?? null);
const title = ref(props.post?.title ?? '');
const isSensitive = ref(props.post?.isSensitive ?? false);

type Asset = Misskey.entities.DriveFile;
const saving = ref(false);
const labels = i18n.ts._portfolio;
const initial = props.post?.creation;
const kinds = ['art', 'comic', 'cos', 'photo', 'review', 'other'] as const;
const declarations = ['original', 'fan', 'repost'] as const;
const kind = ref<typeof kinds[number]>(initial?.kind ?? 'art');
const rights = ref<typeof declarations[number] | ''>(initial?.rights ?? '');
const work = ref(initial?.work ?? '');
const character = ref(initial?.character ?? '');
const credit = ref(initial?.credit ?? '');
const series = ref(initial?.series ?? '');
const pinned = ref(initial?.pinned ?? false);
const showcase = ref(initial?.showcase ?? false);
const seriesOrder = ref<number | ''>(initial?.seriesOrder ?? '');
const validOrder = computed(() => !series.value.trim() || seriesOrder.value === '' || (Number.isInteger(seriesOrder.value) && seriesOrder.value >= 1 && seriesOrder.value <= 9999));
const coverId = ref(initial?.coverId);
const cover = computed(() => files.value.some(file => file.id === coverId.value) ? coverId.value : files.value[0]?.id);
const spoiler = ref(initial?.spoiler ?? false);
const { status, clear } = useCreatorSession(props.post ? undefined : $i?.id, 'gallery', () => {
	if (!title.value && !description.value && !files.value.length && !rights.value && !credit.value && !series.value && !work.value && !spoiler.value && !isSensitive.value && kind.value === 'art') return null;
	return {
		title: title.value, description: description.value, kind: kind.value, rights: rights.value, files: files.value,
		credit: credit.value, series: series.value, work: work.value, character: character.value,
		pinned: pinned.value, showcase: showcase.value, seriesOrder: seriesOrder.value, coverId: coverId.value,
		spoiler: spoiler.value, sensitive: isSensitive.value,
	};
}, draft => {
	if (!Array.isArray(draft.files) || draft.files.length > 32 || !kinds.includes(draft.kind) || (draft.rights && !declarations.includes(draft.rights))) throw new Error();
	files.value = draft.files;
	pinned.value = draft.pinned ?? false;
	showcase.value = draft.showcase ?? false;
	seriesOrder.value = draft.seriesOrder ?? '';
	coverId.value = draft.coverId;
	title.value = draft.title;
	description.value = draft.description;
	kind.value = draft.kind;
	rights.value = draft.rights;
	credit.value = draft.credit;
	series.value = draft.series;
	work.value = draft.work;
	character.value = draft.character;
	spoiler.value = draft.spoiler;
	isSensitive.value = draft.sensitive;
});

const works = computed(() => instance.interestCategories?.flatMap(row => row.works ?? []) ?? []);
const selected = computed(() => works.value.find(item => workTags(item)[0] === work.value));
const characters = computed(() => selected.value ? workTags(selected.value).slice(1) : []);
const suggestions = ref<string[]>([]);
misskeyApi('i/gallery/posts', { limit: 30 }).then(items => {
	suggestions.value = [...new Set(items.flatMap(item => item.creation?.series ? [item.creation.series] : []))];
}).catch(() => { /* Free text remains available. */ });

const ready = computed(() => validOrder.value && !saving.value && !!title.value.trim() && !!files.value.length && !!rights.value && (rights.value !== 'repost' || !!credit.value.trim()));
const editable = computed(() => files.value.filter(canEditImage));

function edit(file: Asset) {
	editDriveImage(file, copy => {
		const index = files.value.findIndex(f => f.id === file.id);
		if (index === -1 || saving.value) return;
		if (coverId.value === file.id) coverId.value = copy.id;
		files.value.splice(index, 1, copy);
	});
}

async function move(file: Asset) {
	const { canceled, folders } = await selectDriveFolder(null);
	if (canceled) return;
	const updated = await os.apiWithDialog('drive/files/update', { fileId: file.id, folderId: folders[0]?.id ?? null });
	const index = files.value.findIndex(f => f.id === updated.id);
	if (index !== -1) files.value.splice(index, 1, updated);
	globalEvents.emit('driveFilesUpdated', [updated]);
}

function pick(ev: MouseEvent, list: Asset[], action: (file: Asset) => void) {
	if (list.length === 1) return action(list[0]);
	os.popupMenu(list.map((file, index) => ({ text: `${index + 1}. ${file.name}`, action: () => action(file) })), ev.currentTarget);
}

function options(ev: MouseEvent, file: Asset) {
	const index = files.value.indexOf(file);

	function reorder(to: number) {
		coverId.value = cover.value;
		files.value = moveItem(files.value, files.value.indexOf(file), to);
	}

	os.popupMenu([
		{ type: 'label', text: file.name },
		file.id !== cover.value ? { text: labels.pickCover, icon: 'ti ti-photo-check', action: () => { coverId.value = file.id; } } : null,
		index > 0 ? { text: i18n.ts._creator.first, icon: 'ti ti-arrow-bar-to-up', action: () => reorder(0) } : null,
		index > 1 ? { text: i18n.ts._creator.previous, icon: 'ti ti-arrow-left', action: () => reorder(index - 1) } : null,
		index < files.value.length - 1 ? { text: i18n.ts._creator.next, icon: 'ti ti-arrow-right', action: () => reorder(index + 1) } : null,
		canEditImage(file) ? { text: i18n.ts._creator.edit, icon: 'ti ti-photo', action: () => edit(file) } : null,
		{ text: i18n.ts.remove, icon: 'ti ti-x', action: () => remove(file) },
	], ev.currentTarget);
}

function chooseFile(anchorElement: EventTarget | null) {
	selectFile({
		anchorElement,
		multiple: true,
	}).then(selected => {
		if (saving.value) return;
		if (selected.some(file => !/^(image|video)\//.test(file.type))) {
			os.alert({ type: 'warning', text: i18n.ts._creator.media });
			return;
		}
		const next = new Map([...files.value, ...selected].map(f => [f.id, f]));
		if (next.size > 32) {
			os.alert({ type: 'error', text: i18n.ts._creator.limit });
			return;
		}
		files.value = [...next.values()];
	});
}

function remove(file: NonNullable<Misskey.entities.GalleryPost['files']>[number]) {
	if (coverId.value === file.id) coverId.value = undefined;
	files.value = files.value.filter(f => f.id !== file.id);
}

async function save() {
	if (!ready.value) return;
	saving.value = true;
	try {
		for (let offset = 0; offset < files.value.length; offset += 4) {
			const batch = files.value.slice(offset, offset + 4);
			const checks = await Promise.all(batch.map(file => misskeyApi('drive/files/show', { fileId: file.id }).catch(err => {
				return err?.code === 'NO_SUCH_FILE' || err?.code === 'ACCESS_DENIED' ? null : undefined;
			})));
			const missing = checks.findIndex(file => !file || file.userId !== $i?.id);
			if (missing >= 0) {
				const reason = checks[missing] === undefined ? i18n.ts._communityEditor.failed : i18n.ts._communityContent.chatFileUnavailable;
				await os.alert({ type: 'warning', text: reason + ' · ' + batch[missing].name });
				return;
			}
		}
		await persist();
	} finally {
		saving.value = false;
	}
}

async function persist() {
	if (!rights.value) return;
	const creation = {
		coverId: cover.value, pinned: pinned.value, showcase: showcase.value,
		seriesOrder: series.value.trim() && seriesOrder.value ? seriesOrder.value : undefined,
		kind: kind.value, rights: rights.value, credit: credit.value.trim(), spoiler: spoiler.value, series: series.value.trim(), work: work.value, character: character.value,
	};
	if (props.post != null) {
		const updated = await os.apiWithDialog('gallery/posts/update', {
			postId: props.post.id,
			title: title.value.trim(),
			creation,
			description: description.value,
			fileIds: files.value.map(file => file.id),
			isSensitive: isSensitive.value,
		});
		globalEvents.emit('galleryUpdated', updated);
		router.push('/gallery/:postId', {
			params: {
				postId: props.post.id,
			},
		});
	} else {
		const created = await os.apiWithDialog('gallery/posts/create', {
			title: title.value.trim(),
			creation,
			description: description.value,
			fileIds: files.value.map(file => file.id),
			isSensitive: isSensitive.value,
		});
		clear();
		globalEvents.emit('galleryUpdated', created);
		files.value = [];
		title.value = '';
		description.value = null;
		credit.value = '';
		rights.value = '';
		kind.value = 'art';
		work.value = '';
		character.value = '';
		series.value = '';
		isSensitive.value = false;
		spoiler.value = false;
		router.push('/gallery/:postId', {
			params: {
				postId: created.id,
			},
		});
	}
}

async function del() {
	if (props.post == null) return;
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.delete,
		text: i18n.ts.deleteConfirm,
	});
	if (canceled) return;
	await os.apiWithDialog('gallery/posts/delete', {
		postId: props.post.id,
	});
	globalEvents.emit('galleryDeleted', props.post.userId);
	router.push('/gallery');
}

const headerActions = computed(() => [{
	icon: 'ti ti-dots',
	text: i18n.ts.more,
	disabled: saving.value,
	handler: (ev: PointerEvent) => {
		os.popupMenu([
			{ text: i18n.ts.attachFile, icon: 'ti ti-plus', action: () => chooseFile(ev.target) },
			props.post ? { text: i18n.ts.delete, icon: 'ti ti-trash', danger: true, action: del } : null,
		], ev.currentTarget);
	},
}]);
</script>

<style lang="scss" module>
.editor {
	max-width: 700px;
	margin-inline: auto;
	small { color: var(--MI_THEME-muted); line-height: 1.6; font-weight: 400; }
}

.series {
	display: flex;
	align-items: end;
	gap: 12px;
	margin-bottom: 8px;
	> :first-child { flex: 1; }
	> :nth-child(2) { width: 32%; }
}

.pair {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 14px;
}

.pair, .pair ~ label { margin-bottom: 16px; }

.plus {
	display: grid;
	place-items: center;
	color: var(--MI_THEME-accent);
	font-size: 1.6rem;
}
</style>
