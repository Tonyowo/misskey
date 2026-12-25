<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="layout.bar" :title="i18n.ts._community.collections" fallback="/my/favorites">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="layout.body">
		<XSavedTabs active="folders"/>
		<h2 :class="[layout.heading, $style.heading]">
			<button class="_button" :aria-pressed="mine" @click="mine = true">{{ labels.createdFolders }}</button>
			<button class="_button" :aria-pressed="!mine" @click="mine = false">{{ labels.savedFolders }}</button>
			<button v-if="mine" class="_button" @click="create"><i class="ti ti-plus" aria-hidden="true"></i> {{ labels.newFolder }}</button>
		</h2>
		<MkPagination :key="String(mine)" :paginator="mine ? paginator : favoritesPaginator" :withControl="mine && controls">
			<template #empty><MkResult type="empty" emptyIcon="ti-folder-heart" :text="i18n.ts._clip.tip"/></template>
			<template #default="{ items }">
				<div v-if="covers" :class="$style.grid">
					<MkA v-for="item in items" :key="item.id" :to="`/clips/${item.id}`" :class="$style.tile">
						<div :class="$style.cover">
							<i class="ti ti-folder-heart" aria-hidden="true"></i>
							<MkLazy v-if="item.notesCount !== 0 && !prefer.s.dataSaver.media && prefer.s.nsfw !== 'force'">
								<XCover :key="item.id" :clipId="item.id"/>
							</MkLazy>
						</div>
						<div :class="$style.name">
							<strong class="_nowrap">{{ item.name }}</strong>
							<span v-if="item.notesCount != null"> · {{ number(item.notesCount) }}</span>
							<i class="ti" :class="item.isPublic ? 'ti-world' : 'ti-lock'" :aria-label="item.isPublic ? i18n.ts.public : i18n.ts.private" role="img"></i>
						</div>
					</MkA>
				</div>
				<div v-else class="_gaps">
					<MkClipPreview v-for="item in items" :key="item.id" :clip="item" :noUserInfo="mine"/>
				</div>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, ref, markRaw } from 'vue';
import { useLibraryFilters } from '../library/filters.js';
import XSavedTabs from '../library/saved-tabs.vue';
import XCover from './cover.vue';
import layout from '../library/library.module.scss';
import { prefer } from '@/preferences.js';
import number from '@/filters/number.js';
import MkPagination from '@/components/MkPagination.vue';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import MkClipPreview from '@/components/MkClipPreview.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { clipsCache } from '@/cache.js';
import { Paginator } from '@/utility/paginator.js';

const labels = i18n.ts._communityLibrary;
const mine = ref(true);
const covers = ref(true);

function menu(ev: PointerEvent) {
	os.popupMenu([
		{ type: 'switch', text: labels.previews, ref: covers },
		...(mine.value ? [{ type: 'switch' as const, text: i18n.ts.sort, ref: controls }] : []),
	], ev.currentTarget ?? ev.target);
}

const paginator = markRaw(new Paginator('clips/list', {
}));

const controls = useLibraryFilters(paginator);
const favoritesPaginator = markRaw(new Paginator('clips/my-favorites', {
	// ページネーションに対応していない
	noPaging: true,
}));

async function create() {
	const { canceled, result } = await os.form(i18n.ts.createNewClip, {
		name: {
			type: 'string',
			label: i18n.ts.name,
		},
		description: {
			type: 'string',
			required: false,
			multiline: true,
			treatAsMfm: true,
			label: i18n.ts.description,
		},
		isPublic: {
			type: 'boolean',
			label: i18n.ts.public,
			default: false,
		},
	});

	if (canceled) return;

	await os.apiWithDialog('clips/create', result);

	clipsCache.delete();

	paginator.reload();
}

let inactive = false;
onDeactivated(() => { inactive = true; });
onActivated(() => {
	if (inactive) void (mine.value ? paginator : favoritesPaginator).reload();
	inactive = false;
});

definePage(() => ({
	title: i18n.ts.clip,
	icon: 'ti ti-folder-heart',
}));
</script>

<style lang="scss" module>

h2.heading {
	margin: 12px 0;
	justify-content: flex-start;
	flex-wrap: wrap;

	button { min-height: 44px; }
	button[aria-pressed=false] { color: var(--MI_THEME-fg); font-weight: 400; }
	button[aria-pressed=true] { font-weight: 600; }
	button:not([aria-pressed]) { margin-inline-start: auto; }
}

.grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 16px 12px;
}

.tile {
	display: block;
	min-width: 0;
	color: var(--MI_THEME-fg);

	&:hover { text-decoration: none; color: var(--MI_THEME-accent); }
}

.cover {
	position: relative;
	aspect-ratio: 2.2;
	overflow: clip;
	border-radius: 11px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);

	> i { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); font-size: 32px; }
	@media (max-width: 600px) { aspect-ratio: 1.45; }
}

.name {
	display: flex;
	align-items: center;
	gap: 5px;
	font-weight: 600;
	i:last-child { margin-left: auto; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
}

.name {
	margin-top: 8px;
	span { flex: none; }
}
</style>
