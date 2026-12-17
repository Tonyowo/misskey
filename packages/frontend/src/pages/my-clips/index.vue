<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="layout.bar" :title="i18n.ts._community.collections" fallback="/my">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="layout.body">
		<h2 :class="[layout.heading, $style.heading]">
			{{ mine ? i18n.ts.myClips : labels.likedClips }}
			<button v-if="mine" class="_button" @click="create">{{ labels.newFolder }}</button>
			<button v-else class="_button" @click="mine = true">{{ i18n.ts.myClips }}</button>
		</h2>
		<MkPagination :key="String(mine)" :paginator="mine ? paginator : favoritesPaginator" :withControl="mine && controls">
			<template #empty><MkResult type="empty" :text="i18n.ts._clip.tip"/></template>
			<template #default="{ items }">
				<div v-if="covers" :class="$style.grid">
					<MkA v-for="item in items" :key="item.id" :to="`/clips/${item.id}`" :class="$style.tile">
						<div :class="$style.cover">
							<i class="ti ti-folder" aria-hidden="true"></i>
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
		<MkA to="/my/favorites" :class="$style.all">
			<i class="ti ti-star" aria-hidden="true"></i>{{ labels.allSaves }}<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, ref, markRaw } from 'vue';
import { useLibraryFilters } from '../library/filters.js';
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
		{ text: mine.value ? labels.likedClips : i18n.ts.myClips, icon: 'ti ti-heart', action: () => { controls.value = false; mine.value = !mine.value; } },
		{ type: 'switch', text: labels.previews, ref: covers },
		...(mine.value ? [{ type: 'switch' as const, text: i18n.ts.sort, ref: controls }] : []),
		{ type: 'label', text: i18n.ts._clip.tip },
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
	icon: 'ti ti-paperclip',
}));
</script>

<style lang="scss" module>

h2.heading { margin: 8px 0; }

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

.name, .all {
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

.all {
	min-height: 56px;
	gap: 12px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	i:first-child { color: var(--MI_THEME-accent); font-size: 19px; }
}
</style>
