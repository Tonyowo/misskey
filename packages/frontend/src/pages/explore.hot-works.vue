<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="ranked.length" class="_panel" :class="$style.panel">
	<MkA to="/works/ranking?board=hot" :class="$style.heading">
		<i class="ti ti-podium" aria-hidden="true"></i>
		<strong>{{ i18n.ts._community.hotWorks }}</strong>
		<span v-if="compact" class="_nowrap">{{ ranked[0].work.title }}</span>
		<i class="ti ti-chevron-right" aria-hidden="true"></i>
	</MkA>
	<div v-if="!compact" :class="$style.grid">
		<MkA v-for="{ work } in ranked" :key="work.id" :to="'/works/' + work.id" :title="work.title">
			<XCover :work="work"/>
			<span class="_nowrap">{{ work.title }}</span>
		</MkA>
	</div>
</section>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import XCover from './kuping-cover.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

defineProps<{ compact?: boolean }>();
const ranked = shallowRef<entities.WorksRankingResponse['items']>([]);
const controller = new AbortController();
onMounted(() => {
	misskeyApi('works/ranking', { board: 'hot' }, undefined, controller.signal).then(({ items }) => {
		if (!controller.signal.aborted) ranked.value = items.slice(0, 3);
	}).catch(() => { /* The feed remains usable without the optional ranking. */ });
});
onBeforeUnmount(() => controller.abort());
</script>

<style lang="scss" module>
.panel {
	padding-inline: 16px;
	box-shadow: var(--home-shadow);
}
.heading {
	min-height: 48px;
	display: flex;
	align-items: center;
	gap: 8px;
	i:first-child { color: var(--MI_THEME-accent); font-size: 1.2em; }
	strong { flex: none; margin-right: auto; }
	span { font-size: .9em; color: var(--MI_THEME-fgTransparentWeak); }
}
.grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 12px;
	padding-bottom: 16px;
	span { display: block; margin-top: 6px; font-size: .9em; }
}
</style>
