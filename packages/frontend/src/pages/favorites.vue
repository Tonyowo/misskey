<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :title="i18n.ts._communityProfile.saved" fallback="/my" :class="$style.frame">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="[feed.feed, $style.frame]">
		<MkPagination :paginator="paginator">
			<template #empty><MkResult type="empty" :text="i18n.ts.noNotes"/></template>

			<template #default="{ items }">
				<MkNote v-for="item in items" :key="item.id" :note="item.note" homeCard withHardMute initiallySaved :class="$style.note"/>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { markRaw, onActivated, onDeactivated, onUnmounted } from 'vue';
import feed from './community-feed.module.scss';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import * as os from '@/os.js';
import MkPagination from '@/components/MkPagination.vue';
import MkNote from '@/components/MkNote.vue';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { removeActivityNote } from '@/utility/community-content.js';
import { Paginator } from '@/utility/paginator.js';

const paginator = markRaw(new Paginator('i/favorites', {
	limit: 10,
}));

function menu(ev: PointerEvent) {
	os.popupMenu([
		{ type: 'label', text: i18n.ts._community.privateSaves },
		{ type: 'link', icon: 'ti ti-paperclip', text: i18n.ts._community.collections, to: '/my/clips' },
	], ev.currentTarget ?? ev.target);
}

let active = true;
let timer: number | undefined;
onActivated(() => {
	if (!active) void paginator.reload();
	active = true;
});
onDeactivated(() => {
	active = false;
	window.clearTimeout(timer);
});
onUnmounted(() => window.clearTimeout(timer));

useGlobalEvent('favoriteChanged', (noteId, saved) => {
	if (!active) return;
	if (saved) {
		window.clearTimeout(timer);
		timer = window.setTimeout(() => void paginator.reload(), 100);
	} else {
		removeActivityNote(paginator, noteId);
	}
});

definePage(() => ({
	title: i18n.ts._communityProfile.saved,
	icon: 'ti ti-star',
}));
</script>

<style lang="scss" module>
.frame { --home-width: 730px; }

.note {
	box-shadow: var(--home-shadow);
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
}
</style>
