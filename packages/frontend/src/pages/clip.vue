<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="layout.bar" :title="labels.clipDetails" fallback="/my/clips">
			<button v-if="clip" class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="[layout.body, $style.body]">
		<MkError v-if="failed" @retry="load"/>
		<MkLoading v-else-if="!clip"/>
		<template v-else>
			<div :class="$style.summary">
				<MkDriveFileThumbnail v-if="cover" :file="cover" fit="cover" large :class="$style.cover"/>
				<div :class="$style.description">
					<small>{{ clip.isPublic ? i18n.ts.public : i18n.ts._community.privateSaves }}<template v-if="clip.notesCount != null"> · {{ i18n.ts.notesCount }} {{ clip.notesCount }}</template></small>
					<h2>{{ clip.name }}</h2>
					<Mfm v-if="clip.description" :text="clip.description" :isNote="false"/>
					<div v-if="!isOwned" :class="$style.user">
						<MkA :to="userPage(clip.user)"><MkUserName :user="clip.user"/></MkA>
						<MkButton v-if="$i" rounded primary @click="favorited ? unfavorite() : favorite()">
							<i :class="favorited ? 'ti ti-bookmark-filled' : 'ti ti-bookmark'" aria-hidden="true"></i> {{ favorited ? i18n.ts.unfavorite : i18n.ts.favorite }} {{ clip.favoritedCount }}
						</MkButton>
					</div>
				</div>
			</div>
			<MkPagination v-slot="{ items }" :paginator="paginator" :withControl="controls">
				<div>
					<template v-for="note in items" :key="note.id">
						<MkNote v-if="full" :note="note" homeCard withHardMute/>
						<XEntry v-else :note="note" :time="note.createdAt">
							<template v-if="isOwned" #default>
								<button class="_button" :class="$style.remove" :aria-label="i18n.ts.unclip" @click="remove(note.id)"><i class="ti ti-folder-minus" aria-hidden="true"></i></button>
							</template>
						</XEntry>
					</template>
				</div>
			</MkPagination>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, watch, provide, ref, markRaw } from 'vue';
import * as Misskey from 'misskey-js';
import { url } from '@@/js/config.js';
import type { MenuItem } from '@/types/menu.js';
import type { MenuButton } from '@/types/menu.js';
import { useLibraryFilters } from './library/filters.js';
import layout from './library/library.module.scss';
import XEntry from './library/entry.vue';
import { previewFile } from './library/preview.js';
import { userPage } from '@@/js/user.js';
import MkPagination from '@/components/MkPagination.vue';
import MkNote from '@/components/MkNote.vue';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import { globalEvents, useGlobalEvent } from '@/events.js';
import { useRouter } from '@/router.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import MkButton from '@/components/MkButton.vue';
import { clipsCache } from '@/cache.js';
import { isSupportShare } from '@/utility/navigator.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { prefer } from '@/preferences.js';
import { genEmbedCode } from '@/utility/get-embed-code.js';
import { assertServerContext, serverContext } from '@/server-context.js';
import { Paginator } from '@/utility/paginator.js';

// contextは非ログイン状態の情報しかないためログイン時は利用できない
const CTX_CLIP = !$i && assertServerContext(serverContext, 'clip') ? serverContext.clip : null;

const props = defineProps<{
	clipId: string,
}>();

const clip = ref<Misskey.entities.Clip | null>(CTX_CLIP);
const favorited = ref(false);
const paginator = markRaw(new Paginator('clips/notes', {
	limit: 10,
	canSearch: true,
	computedParams: computed(() => ({
		clipId: props.clipId,
	})),
}));

const isOwned = computed<boolean | null>(() => $i && clip.value && ($i.id === clip.value.userId));

const labels = i18n.ts._communityLibrary;
const router = useRouter();
const full = ref(false);
const controls = useLibraryFilters(paginator);
const failed = ref(false);
const cover = computed(() => paginator.items.value.slice(0, 3).map(previewFile).find(Boolean));

async function load() {
	const id = props.clipId;
	failed.value = false;
	clip.value = null;
	try {
		const result = CTX_CLIP?.id === id ? CTX_CLIP : await misskeyApi('clips/show', { clipId: id });
		if (props.clipId !== id) return;
		clip.value = result;
		favorited.value = result.isFavorited ?? false;
	} catch {
		if (props.clipId === id) failed.value = true;
	}
}

watch(() => props.clipId, load, { immediate: true });
useGlobalEvent('noteDeleted', id => paginator.removeItem(id));

function menu(ev: PointerEvent) {
	const anchor = ev.currentTarget ?? ev.target;
	os.popupMenu([
		{ type: 'switch', text: labels.full, ref: full },
		{ type: 'switch', text: i18n.ts.search, ref: controls },
		...clipActions(anchor),
	], anchor);
}

async function remove(noteId: string) {
	const target = clip.value;
	if (!target || !isOwned.value) return;
	const { canceled } = await os.confirm({ type: 'warning', text: i18n.tsx._communityLibrary.keepSaved({ name: target.name }) });
	if (canceled) return;
	await os.apiWithDialog('clips/remove-note', { clipId: target.id, noteId });
	clipsCache.delete();
	globalEvents.emit('noteRemovedFromClip', target.id, noteId);
}

useGlobalEvent('noteRemovedFromClip', (clipId, noteId) => {
	if (!clip.value || clip.value.id !== clipId) return;
	if (clip.value.notesCount != null) clip.value.notesCount = Math.max(0, clip.value.notesCount - 1);
	paginator.removeItem(noteId);
	if (!paginator.items.value.length && paginator.canFetchOlder.value) void paginator.reload();
});

provide('currentClip', clip);

function favorite() {
	os.apiWithDialog('clips/favorite', {
		clipId: props.clipId,
	}).then(() => {
		favorited.value = true;
	});
}

async function unfavorite() {
	const confirm = await os.confirm({
		type: 'warning',
		text: i18n.ts.unfavoriteConfirm,
	});
	if (confirm.canceled) return;
	os.apiWithDialog('clips/unfavorite', {
		clipId: props.clipId,
	}).then(() => {
		favorited.value = false;
	});
}

function clipActions(anchor: EventTarget | null): MenuButton[] {
	const target = clip.value;
	if (!target || !isOwned.value) return [];
	return [{
		icon: 'ti ti-pencil',
		text: i18n.ts.edit,
		action: async (): Promise<void> => {
			const { canceled, result } = await os.form(target.name, {
				name: {
					type: 'string',
					label: i18n.ts.name,
					default: target.name,
				},
				description: {
					type: 'string',
					required: false,
					multiline: true,
					treatAsMfm: true,
					label: i18n.ts.description,
					default: target.description,
				},
				isPublic: {
					type: 'boolean',
					label: i18n.ts.public,
					default: target.isPublic,
				},
			});

			if (canceled || target.id !== props.clipId) return;

			const updated = await os.apiWithDialog('clips/update', {
				clipId: target.id,
				...result,
			});
			if (updated.id === props.clipId) clip.value = updated;

			clipsCache.delete();
		},
	}, ...(target.isPublic ? [{
		icon: 'ti ti-share',
		text: i18n.ts.share,
		action: (): void => {
			const menuItems: MenuItem[] = [];

			menuItems.push({
				icon: 'ti ti-link',
				text: i18n.ts.copyUrl,
				action: () => {
					copyToClipboard(`${url}/clips/${target.id}`);
				},
			});

			if (prefer.s.devMode) menuItems.push({
				icon: 'ti ti-code',
				text: i18n.ts.embed,
				action: () => {
					genEmbedCode('clips', target.id);
				},
			});

			if (isSupportShare()) {
				menuItems.push({
					icon: 'ti ti-share',
					text: i18n.ts.share,
					action: async () => {
						navigator.share({
							title: target.name,
							text: target.description ?? '',
							url: `${url}/clips/${target.id}`,
						});
					},
				});
			}

			os.popupMenu(menuItems, anchor);
		},
	}] satisfies MenuButton[] : []), {
		icon: 'ti ti-trash',
		text: i18n.ts.delete,
		danger: true,
		action: async (): Promise<void> => {
			const { canceled } = await os.confirm({
				type: 'warning',
				danger: true,
				okText: i18n.ts.delete,
				text: i18n.tsx.deleteAreYouSure({ x: target.name }),
			});
			if (canceled || target.id !== props.clipId) return;

			await os.apiWithDialog('clips/delete', {
				clipId: target.id,
			});

			clipsCache.delete();
			if (target.id === props.clipId) router.replace('/my/clips');
		},
	}];
}

definePage(() => ({
	title: clip.value ? clip.value.name : i18n.ts.clip,
	icon: 'ti ti-folder-heart',
}));
</script>

<style lang="scss" module>
.body { padding-top: 14px; }

.summary {
	border-radius: 14px;
	background: var(--MI_THEME-bg);
	overflow: clip;
	margin-bottom: 14px;
}

.summary .cover {
	width: 100%;
	aspect-ratio: 2.9;
	border-radius: 0;
	@media (max-width: 600px) { aspect-ratio: 1.96; }
}

.description {
	padding: 14px;
	line-height: 1.6;
	small { color: var(--MI_THEME-accent); }
	h2 { margin: 4px 0; font-size: 1.25rem; color: var(--MI_THEME-fg); }
}

.user { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; }
.remove { width: 44px; min-height: 44px; color: var(--MI_THEME-accent); }
</style>
