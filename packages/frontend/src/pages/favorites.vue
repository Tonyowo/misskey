<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :title="i18n.ts._communityProfile.saved" fallback="/my" :class="$style.frame"/>
	</template>
	<div :class="[feed.feed, $style.frame]">
		<div class="_panel" :class="$style.summary">
			<span><i class="ti ti-lock" aria-hidden="true"></i>{{ i18n.ts._community.privateSaves }}</span>
			<MkA to="/my/clips"><i class="ti ti-folder" aria-hidden="true"></i>{{ i18n.ts._community.collections }}<i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</div>
		<MkPagination :paginator="paginator">
			<template #empty>
				<MkResult type="empty" emptyIcon="ti-bookmark" :text="i18n.ts._viewFeedback.saved">
					<MkA class="_link" :class="$style.discover" to="/explore">{{ i18n.ts._community.discover }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				</MkResult>
			</template>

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
	icon: 'ti ti-bookmark',
}));
</script>

<style lang="scss" module>
.discover { display: flex; align-items: center; justify-content: center; min-height: 44px; margin-inline: auto; padding-inline: 14px; }
.frame { --home-width: var(--home-library-width, 730px); }

.summary {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	padding: 4px 16px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));

	> * { display: flex; align-items: center; gap: 6px; min-height: 44px; }
	> a { color: var(--MI_THEME-accent); font-weight: 600; }
}

.note {
	box-shadow: var(--home-shadow);
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
}
</style>
