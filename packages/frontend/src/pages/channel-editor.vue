<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div :class="tools.page">
		<div v-if="channelId == null || channel != null" class="_gaps_m">
			<div v-if="bannerUrl" class="_gaps_s">
				<img :src="bannerUrl" alt="" :class="$style.banner"/>
				<MkButton rounded @click="removeBannerImage"><i class="ti ti-trash"></i> {{ i18n.ts._channel.removeBanner }}</MkButton>
			</div>
			<button v-else type="button" class="_button" :class="$style.upload" @click="setBannerImage">
				<i class="ti ti-photo-plus" aria-hidden="true"></i> {{ i18n.ts._channel.setBanner }}
			</button>
			<MkInput v-model="name">
				<template #label>{{ i18n.ts.name }}</template>
			</MkInput>

			<MkTextarea v-model="description" mfmAutocomplete :mfmPreview="true">
				<template #label>{{ i18n.ts.description }}</template>
			</MkTextarea>

			<label :class="$style.color">
				{{ i18n.ts.color }}
				<span>{{ color }}</span>
				<input v-model="color" type="color"/>
			</label>

			<MkSwitch v-model="isSensitive">
				<template #label>{{ i18n.ts.sensitive }}</template>
			</MkSwitch>

			<MkSwitch v-model="allowRenoteToExternal">
				<template #label>{{ i18n.ts._channel.allowRenoteToExternal }}</template>
			</MkSwitch>

			<MkFolder :defaultOpen="pinnedNoteIds.length > 0">
				<template #suffix>{{ pinnedNoteIds.length }}</template>
				<template #label>{{ i18n.ts.pinnedNotes }}</template>

				<div class="_gaps">
					<MkButton rounded @click="addPinnedNote()"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>

					<MkDraggable
						:modelValue="pinnedNoteIds.map(id => ({ id }))"
						direction="vertical"
						manualDragStart
						@update:modelValue="v => pinnedNoteIds = v.map(x => x.id)"
					>
						<template #default="{ item, index, dragStart }">
							<div :class="$style.pinnedNote">
								<span aria-hidden="true" :class="$style.pinnedNoteHandle" :draggable="true" @dragstart.stop="dragStart"><i class="ti ti-menu"></i></span>
								<MkA class="_link _nowrap" :to="`/notes/${item.id}`">{{ item.id }}</MkA>
								<button type="button" class="_button" :disabled="index === 0" :aria-label="i18n.ts._toolbox.moveUp" @click="movePin(index, -1)"><i class="ti ti-chevron-up"></i></button>
								<button type="button" class="_button" :disabled="index === pinnedNoteIds.length - 1" :aria-label="i18n.ts._toolbox.moveDown" @click="movePin(index, 1)"><i class="ti ti-chevron-down"></i></button>
								<button type="button" class="_button" :aria-label="i18n.ts.remove" :class="$style.pinnedNoteRemove" @click="removePinnedNote(item.id)"><i class="ti ti-x"></i></button>
							</div>
						</template>
					</MkDraggable>
				</div>
			</MkFolder>

			<div class="_buttons">
				<MkButton primary rounded :class="tools.primary" :disabled="saving || !name.trim()" @click="save()"><i class="ti ti-device-floppy"></i> {{ channelId ? i18n.ts.save : i18n.ts.create }}</MkButton>
				<MkButton v-if="channelId" :disabled="saving" rounded danger @click="archive()"><i class="ti ti-trash"></i> {{ i18n.ts.archive }}</MkButton>
			</div>
		</div>
		<MkResult v-else-if="failed" type="error">
			<MkButton rounded @click="fetchChannel">{{ i18n.ts.retry }}</MkButton>
		</MkResult>
		<MkLoading v-else/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import * as Misskey from 'misskey-js';
import tools from './tools.module.scss';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import { selectFile } from '@/utility/drive.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import MkFolder from '@/components/MkFolder.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkDraggable from '@/components/MkDraggable.vue';
import { useRouter } from '@/router.js';

const router = useRouter();

const props = defineProps<{
	channelId?: string;
}>();

const channel = ref<Misskey.entities.Channel | null>(null);
const name = ref<string>('');
const description = ref<string | null>(null);
const bannerUrl = ref<string | null>(null);
const bannerId = ref<string | null>(null);
const color = ref('#000000');
const isSensitive = ref(false);
const allowRenoteToExternal = ref(true);
const pinnedNoteIds = ref<Misskey.entities.Note['id'][]>([]);

const saving = ref(false);
const failed = ref(false);

async function fetchChannel() {
	if (props.channelId == null) return;

	failed.value = false;
	const result = await misskeyApi('channels/show', { channelId: props.channelId }).catch(() => null);
	if (!result) {
		failed.value = true;
		return;
	}

	name.value = result.name;
	description.value = result.description;
	bannerId.value = result.bannerId;
	bannerUrl.value = result.bannerUrl;
	isSensitive.value = result.isSensitive;
	pinnedNoteIds.value = result.pinnedNoteIds;
	color.value = result.color.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3');
	allowRenoteToExternal.value = result.allowRenoteToExternal;

	channel.value = result;
}

fetchChannel();

async function addPinnedNote() {
	const { canceled, result: value } = await os.inputText({
		title: i18n.ts.noteIdOrUrl,
	});
	if (canceled || value == null) return;
	const fromUrl = value.includes('/') ? value.split('/').pop() : null;
	const note = await os.apiWithDialog('notes/show', {
		noteId: fromUrl ?? value,
	});
	if (pinnedNoteIds.value.includes(note.id) || pinnedNoteIds.value.length >= 50) {
		os.alert({ type: 'info', text: pinnedNoteIds.value.includes(note.id) ? i18n.ts._toolbox.duplicatePin : i18n.ts._toolbox.pinLimit });
		return;
	}
	pinnedNoteIds.value.unshift(note.id);
}

function movePin(index: number, offset: -1 | 1) {
	const ids = pinnedNoteIds.value;
	const target = index + offset;
	if (target < 0 || target >= ids.length) return;
	ids.splice(target, 0, ...ids.splice(index, 1));
}

function removePinnedNote(id: string) {
	pinnedNoteIds.value = pinnedNoteIds.value.filter(x => x !== id);
}

async function save() {
	if (saving.value || !name.value.trim()) return;
	const params = {
		name: name.value.trim(),
		description: description.value,
		...(bannerId.value !== channel.value?.bannerId ? { bannerId: bannerId.value } : {}),
		pinnedNoteIds: pinnedNoteIds.value,
		color: color.value,
		isSensitive: isSensitive.value,
		allowRenoteToExternal: allowRenoteToExternal.value,
	} satisfies Misskey.entities.ChannelsCreateRequest;

	saving.value = true;
	try {
		if (props.channelId != null) {
			channel.value = await os.apiWithDialog('channels/update', { ...params, channelId: props.channelId });
		} else {
			const created = await os.apiWithDialog('channels/create', params);
			router.push('/channels/:channelId', { params: { channelId: created.id } });
		}
	} finally {
		saving.value = false;
	}
}

async function archive() {
	if (props.channelId == null) return;

	const { canceled } = await os.confirm({
		type: 'warning',
		title: i18n.tsx.channelArchiveConfirmTitle({ name: name.value }),
		text: i18n.ts.channelArchiveConfirmDescription,
	});
	if (canceled) return;

	misskeyApi('channels/update', {
		channelId: props.channelId,
		isArchived: true,
	}).then(() => {
		os.success();
	});
}

function setBannerImage(evt: PointerEvent) {
	selectFile({
		anchorElement: evt.currentTarget ?? evt.target,
		multiple: false,
	}).then(file => {
		bannerId.value = file.id;
		bannerUrl.value = file.url;
	});
}

function removeBannerImage() {
	bannerId.value = null;
	bannerUrl.value = null;
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: props.channelId ? i18n.ts._channel.edit : i18n.ts._channel.create,
	icon: 'ti ti-device-tv',
}));
</script>

<style lang="scss" module>
.color {
	display: flex;
	align-items: center;
	gap: 12px;
	span { margin-inline-start: auto; }
	input {
		width: 52px;
		height: 44px;
		padding: 6px;
		border: 0;
		border-radius: 12px;
		background: var(--MI_THEME-bg);
		cursor: pointer;
	}
}

.banner, .upload {
	width: 100%;
	border-radius: 14px;
}

.banner {
	aspect-ratio: 2 / 1;
	object-fit: cover;
}

.upload {
	min-height: 100px;
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	font-weight: 600;
}

.pinnedNote {
	display: flex;
	align-items: center;
	gap: 4px;

	> a { min-width: 0; flex: 1; }
	> button { width: 44px; height: 44px; }
	> button:disabled { opacity: 0.35; }
}

.pinnedNoteRemove { color: var(--MI_THEME-error); }

.pinnedNoteHandle {
	cursor: move;
	padding: 8px;
	opacity: 0.6;
}
</style>
