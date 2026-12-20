<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="loading || items.length" class="_panel" :class="$style.panel">
	<h2><i class="ti ti-user-search" aria-hidden="true"></i>{{ kp.peopleSearch }}</h2>
	<MkLoading v-if="loading && !items.length"/>
	<div v-else :class="$style.results">
		<MkA v-for="item in items" :key="item.key" :to="'/works/' + item.workId + '/people/' + item.key">
			<XFace :role="item"/>
			<span>{{ item.name }}<small>{{ [...item.jobs.map(creditLabel), item.workTitle].filter(Boolean).join(' · ') }}</small></span>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</div>
</section>
</template>

<script lang="ts" setup>
import { onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import XFace from './kuping-face.vue';
import { creditLabel } from './kuping-media.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const props = defineProps<{ query: string }>();
const kp = i18n.ts._kuping;
const items = shallowRef<entities.WorksPeopleResponse>([]);
const loading = ref(false);
let request: AbortController | undefined;
let timer: number | undefined;

watch(() => props.query, query => {
	window.clearTimeout(timer);
	request?.abort();
	request = undefined;
	loading.value = false;
	items.value = [];
	const value = query.trim();
	if (!value) return;
	timer = window.setTimeout(async () => {
		const current = new AbortController();
		request = current;
		loading.value = true;
		try {
			const result = await misskeyApi('works/people', { query: value, limit: 6 }, undefined, current.signal);
			if (request === current) items.value = result;
		} catch {
			if (request === current) items.value = [];
		} finally {
			if (request === current) loading.value = false;
		}
	}, 240);
}, { immediate: true });
onUnmounted(() => {
	window.clearTimeout(timer);
	request?.abort();
});
</script>

<style lang="scss" module>
.panel {
	padding: clamp(14px, 3vw, 20px);
	box-shadow: var(--home-shadow);

	h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; font-size: 1.07rem; }
	h2 i, a > i { color: var(--MI_THEME-accent); }
}
.results {
	a {
		display: grid;
		grid-template-columns: 42px minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		padding-block: 10px;
		border-top: 1px solid var(--MI_THEME-divider);
		&:first-child { border-top: none; }
	}
	span { min-width: 0; overflow-wrap: anywhere; }
	small { display: block; margin-top: 4px; color: var(--MI_THEME-fgTransparentWeak); font-size: .84rem; }
	a:hover, a:focus-visible { color: var(--MI_THEME-accent); }
}
</style>
