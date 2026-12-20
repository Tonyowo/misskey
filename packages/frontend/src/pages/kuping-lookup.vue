<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="sources.length" class="_panel _gaps_s" :class="$style.panel">
	<h2>{{ kp.other }}</h2>
	<small>{{ kp.sendTerm }}</small>
	<div class="_buttons">
		<MkButton v-for="source in sources" :key="source" rounded :primary="selected === source" :disabled="loading || saving" @click="search(source)">
			<i class="ti ti-search" aria-hidden="true"></i> {{ source === 'bangumi' ? 'Bangumi' : 'NeoDB' }}
		</MkButton>
	</div>
	<MkLoading v-if="loading"/>
	<MkError v-else-if="failed && selected" @retry="search(selected)"/>
	<p v-else-if="selected && !items.length" role="status">{{ kp.noCandidates }}</p>
	<div v-for="item in items" :key="item.ticket" :class="$style.row">
		<XCover :work="item"/>
		<div :class="$style.info">
			<strong>{{ item.title }}</strong>
			<small>{{ [catalogueName(item.category, item.categoryName), item.year || '', mediaLine(item.mediaInfo), item.aliases].filter(Boolean).join(' · ') }}</small>
		</div>
		<MkA v-if="item.workId" :to="'/works/' + item.workId" class="_link">{{ i18n.ts._communityWorks.work }}</MkA>
		<MkButton v-else rounded small :disabled="saving" @click="add(item)">{{ kp.addTitle }}</MkButton>
	</div>
</section>
</template>

<script lang="ts" setup>
import { mediaLine } from './kuping-media.js';
import { catalogueName, workCategories } from '@/utility/interest-directory.js';
import { onUnmounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import XCover from './kuping-cover.vue';

const props = defineProps<{ query: string; category: string }>();
const emit = defineEmits<{ imported: [] }>();
type Source = entities.WorksSourcesResponse[number];
const kp = i18n.ts._kuping;
const router = useRouter();
const sources = shallowRef<Source[]>([]);
const selected = ref<Source>();
const items = shallowRef<entities.WorksLookupResponse>([]);
const loading = ref(false);
const saving = ref(false);
const failed = ref(false);
const controller = new AbortController();
onUnmounted(() => controller.abort());

void misskeyApi('works/sources', {}, undefined, controller.signal).then(rows => {
	sources.value = rows.filter(provider => !props.category || workCategories[provider].includes(props.category));
}).catch(() => {
	// Keep the local catalogue usable when external search is unavailable.
});

async function search(provider: Source) {
	if (loading.value || saving.value) return;
	selected.value = provider;
	loading.value = true;
	failed.value = false;
	items.value = [];
	try {
		items.value = await misskeyApi('works/lookup', { provider, query: props.query, category: props.category || undefined }, undefined, controller.signal);
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

async function add(item: entities.WorksLookupResponse[number]) {
	if (saving.value) return;
	saving.value = true;
	try {
		const result = await os.confirm({
			type: 'question', plainText: true, okText: kp.addTitle, title: [catalogueName(item.category, item.categoryName), item.year || '', mediaLine(item.mediaInfo)].filter(Boolean).join(' · '),
			text: i18n.tsx._kuping.confirmTitle({ title: item.title }),
		});
		if (result.canceled || controller.signal.aborted) return;
		const { workId } = await misskeyApi('works/import', { ticket: item.ticket });
		if (!controller.signal.aborted && router.currentRoute.value.path === '/works') {
			router.push('/works/:workId', { params: { workId } });
			emit('imported');
		}
	} catch (error) {
		if (controller.signal.aborted) return;
		if (error && typeof error === 'object' && 'code' in error && error.code === 'WORK_REVIEW_PENDING') {
			items.value = items.value.filter(row => row !== item);
			await os.alert({ type: 'info', text: kp.queued });
		} else {
			await os.alert({ type: 'error', text: kp.unavailable });
		}
	} finally {
		saving.value = false;
	}
}
</script>

<style lang="scss" module>
.panel {
	padding: clamp(14px, 3vw, 22px);

	h2 {
		font-size: 1.05em;
		margin: 0;
	}

	small {
		display: block;
		color: var(--MI_THEME-fgTransparentWeak, var(--MI_THEME-fg));
		line-height: 1.6;
	}
}

.row {
	display: grid;
	grid-template-columns: 54px minmax(0, 1fr) auto;
	align-items: center;
	gap: 12px;
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 12px;
}

.info {
	overflow-wrap: anywhere;
	line-height: 1.5;
}
</style>
