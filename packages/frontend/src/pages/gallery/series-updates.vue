<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="failed || updates.length" class="_panel" :class="$style.panel">
	<strong><i class="ti ti-books" aria-hidden="true"></i> {{ i18n.ts._watchlist.updates }}</strong>
	<MkError v-if="failed" @retry="load"/>
	<div v-for="row in updates.slice(0, limit)" :key="row.postId" :class="$style.row">
		<MkA :to="'/gallery/' + row.postId" @click="read(row)">
			{{ row.series }} <small>@{{ row.username }}</small>
		</MkA>
		<button class="_textButton" :disabled="pending.has(row.postId)" @click="read(row)">{{ i18n.ts._watchlist.read }}</button>
	</div>
	<button v-if="updates.length > limit" class="_textButton" @click="limit += 5">{{ i18n.ts.loadMore }}</button>
</section>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, onMounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { seriesKey } from './series.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useInterval } from '@@/js/use-interval.js';
import { useGlobalEvent } from '@/events.js';

const emit = defineEmits<{ count: [number] }>();
const updates = shallowRef<entities.IGalleryUpdatesResponse>([]);
const failed = ref(false);
const pending = ref(new Set<string>());
const limit = ref(3);
let active = false;
let generation = 0;

async function load() {
	if (!active || pending.value.size) return;
	const id = ++generation;
	try {
		const result = await misskeyApi('i/gallery/updates', {}, undefined, AbortSignal.timeout(15000));
		if (generation !== id) return;
		updates.value = result;
		emit('count', result.length);
		failed.value = false;
	} catch {
		if (generation === id) failed.value = true;
	}
}

async function markAllRead() {
	const newest = updates.value[0];
	if (!newest) return;
	generation++;
	try {
		await misskeyApi('i/registry/set', {
			scope: ['client', 'community', 'gallery_seen'], key: '*', value: { postId: newest.postId },
		}, undefined, AbortSignal.timeout(15000));
		updates.value = updates.value.filter(item => item.postId > newest.postId);
		emit('count', updates.value.length);
	} catch {
		failed.value = true;
	}
}

defineExpose({ markAllRead });

async function read(row: entities.IGalleryUpdatesResponse[number]) {
	if (pending.value.has(row.postId)) return;
	generation++;
	pending.value.add(row.postId);
	try {
		await misskeyApi('i/registry/set', {
			scope: ['client', 'community', 'gallery_seen'],
			key: seriesKey(row.userId, row.series), value: { postId: row.postId },
		}, undefined, AbortSignal.timeout(15000));
		updates.value = updates.value.filter(item => item.postId !== row.postId);
		emit('count', updates.value.length);
	} catch {
		failed.value = true;
	} finally {
		pending.value.delete(row.postId);
	}
}

function activate() {
	if (active) return;
	active = true;
	load();
}

onMounted(activate);
onActivated(activate);
onDeactivated(() => { active = false; });
useGlobalEvent('gallerySeriesSaved', load);
useInterval(() => {
	if (!window.document.hidden) load();
}, 60000, { immediate: false, afterMounted: true });
</script>

<style lang="scss" module>
.panel {
	padding: 14px 16px;
	margin-block: 10px;
}

.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 14px;
	min-height: 44px;
	overflow-wrap: anywhere;
	small { color: var(--MI_THEME-muted); }
	button { flex: none; min-height: 44px; }
}
</style>
