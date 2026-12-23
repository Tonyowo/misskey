<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel _gaps_s" :class="$style.panel">
	<div :class="$style.line">
		<strong><i class="ti ti-books" aria-hidden="true"></i> {{ name }}</strong>
		<button v-if="saveError" class="_textButton" @click="checkSaved">{{ i18n.ts.retry }}</button>
		<button v-else-if="$i" class="_textButton" :disabled="busy" :aria-pressed="saved" @click="toggle">{{ saved ? labels.saved : labels.save }}</button>
	</div>
	<small v-if="$i && current && userId !== $i.id">{{ i18n.ts._watchlist.remind }}</small>
	<MkError v-if="failed" @retry="load"/>
	<div v-else :class="$style.line">
		<MkA v-if="previous" :to="'/gallery/' + previous.id" :title="previous.title">{{ labels.prev }}</MkA>
		<button class="_textButton" :aria-expanded="expanded" @click="expanded = !expanded">{{ labels.directory }} <i class="ti ti-chevron-down" aria-hidden="true"></i></button>
		<MkA v-if="next" :to="'/gallery/' + next.id" :title="next.title">{{ labels.next }}</MkA>
	</div>
	<MkPagination v-if="expanded" :paginator="directory" :pullToRefresh="false">
		<template #default="{ items }">
			<MkA v-for="item in items" :key="item.id" :class="$style.entry" :to="'/gallery/' + item.id" :aria-current="item.id === current ? 'page' : undefined">
				<strong v-if="item.creation?.seriesOrder">{{ item.creation.seriesOrder }} · </strong>{{ item.title }} <small v-if="!current"><MkAcct :user="item.user"/></small>
			</MkA>
		</template>
		<template #empty>{{ labels.missing }}</template>
	</MkPagination>
</section>
</template>

<script lang="ts" setup>
import { markRaw, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { Paginator } from '@/utility/paginator.js';
import MkPagination from '@/components/MkPagination.vue';
import { globalEvents, useGlobalEvent } from '@/events.js';
import { apiWithDialog } from '@/os.js';
import { seriesScope, seriesKey } from './series.js';

const props = defineProps<{ userId: string; name: string; current?: string }>();
const emit = defineEmits<{ remove: [] }>();
const labels = i18n.ts._portfolio;
const params = { userId: props.userId, series: props.name, order: 'series' as const };
const directory = markRaw(new Paginator('users/gallery/posts', { limit: 12, params, ranked: true, canFetchDetection: 'limit', order: 'oldest', initialDirection: 'newer' }));
const expanded = ref(false);
const previous = shallowRef<entities.GalleryPost>();
const next = shallowRef<entities.GalleryPost>();
const saved = ref(!props.current);
const busy = ref(false);
const failed = ref(false);
const saveError = ref(false);
const key = seriesKey(props.userId, props.name);

let revision = 0;

function refresh(author: string): void {
	if (props.userId !== author) return;
	if (expanded.value) directory.reload();
	void load();
}

useGlobalEvent('galleryDeleted', refresh);
useGlobalEvent('galleryUpdated', post => refresh(post.userId));

async function load() {
	if (!props.current) return;
	const current = ++revision;
	failed.value = false;
	try {
		const [before, after] = await Promise.all([
			misskeyApi('users/gallery/posts', { ...params, untilId: props.current, limit: 1 }),
			misskeyApi('users/gallery/posts', { ...params, sinceId: props.current, limit: 1 }),
		]);
		if (revision !== current) return;
		previous.value = before[0];
		next.value = after[0];
	} catch {
		if (revision === current) failed.value = true;
	}
}

async function checkSaved() {
	if (!$i || !props.current) return;
	busy.value = true;
	saveError.value = false;
	try {
		const entries = await misskeyApi<Record<string, unknown>>('i/registry/get-all', { scope: seriesScope });
		saved.value = Object.hasOwn(entries, key);
	} catch {
		saveError.value = true;
	} finally {
		busy.value = false;
	}
}

async function toggle() {
	if (!$i || busy.value || saveError.value) return;
	busy.value = true;
	try {
		if (saved.value) {
			await apiWithDialog('i/registry/remove', { scope: seriesScope, key });
			emit('remove');
		} else {
			await apiWithDialog('i/registry/set', { scope: seriesScope, key, value: params });
		}
		saved.value = !saved.value;
		globalEvents.emit('gallerySeriesSaved', key, saved.value);
	} finally {
		busy.value = false;
	}
}

useGlobalEvent('gallerySeriesSaved', (changed, state) => {
	if (key === changed) saved.value = state;
});

load();
checkSaved();
</script>

<style lang="scss" module>
.panel {
	padding: 12px 16px;
	margin-block: 12px;
	background: var(--MI_THEME-bg);
	overflow-wrap: anywhere;
}

.line {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	align-items: center;
	gap: 8px;
	a, button { line-height: 44px; color: var(--MI_THEME-accent); }
}

.entry {
	display: block;
	border-top: 1px solid var(--MI_THEME-divider);
	padding-block: 12px;
	&[aria-current] { color: var(--MI_THEME-accent); font-weight: 600; }
}
</style>
