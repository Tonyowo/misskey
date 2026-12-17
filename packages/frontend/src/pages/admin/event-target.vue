<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps_s" :class="$style.panel">
	<strong>{{ labels.target }}</strong>
	<div class="_buttons">
		<MkButton v-for="(label, key) in modes" :key="key" small rounded :primary="mode === key" @click="change(key)">{{ label }}</MkButton>
	</div>
	<MkInput v-if="mode === 'topic' || mode === 'album'" v-model="input"><template #label>{{ i18n.ts._community.topic }}</template></MkInput>
	<template v-if="mode === 'work' || mode === 'channel'">
		<MkInput v-model="query" @keydown.enter.prevent="search()">
			<template #label>{{ i18n.ts.search }} · {{ modes[mode] }}</template>
		</MkInput>
		<MkButton small :disabled="busy || !query.trim()" @click="search()"><i class="ti ti-search"></i> {{ i18n.ts.search }}</MkButton>
		<small v-if="failed">{{ i18n.ts.retry }}</small>
		<small v-if="rows?.length === 0">{{ i18n.ts.notFound }}</small>
		<MkButton v-for="row in rows" :key="row.id" small @click="select(row)">{{ row.name }}</MkButton>
		<strong v-if="selected">{{ selected.name }}</strong>
		<MkInput v-if="selected?.work && selected.work.episodes > 0" v-model="number" inputmode="numeric">
			<template #label>{{ i18n.ts._watchlist.discuss }} · {{ labels.number }} (1–{{ selected.work.episodes }})</template>
			<template #caption>{{ i18n.ts.optional }}</template>
		</MkInput>
	</template>
	<div class="_gaps_s" :class="$style.preview">
		<small>{{ i18n.ts.preview }} · {{ existing ? i18n.ts._announcement.forExistingUsers : i18n.ts.public }} · {{ ends.replace('T', ' ') || labels.noDeadline }}</small>
		<span v-if="target === '' && !busy" role="alert">{{ labels.invalid }}</span>
		<MkA v-else-if="channel" class="_link" :to="'/channels/' + channel">/channels/{{ channel }}</MkA>
		<template v-else-if="tag">
			<MkA class="_link" :to="topicPath(tag)">#{{ discussionLabel(tag) }}</MkA>
			<span v-if="preview?.initialCw"><i class="ti ti-eye-off" aria-hidden="true"></i> {{ preview.initialCw }}</span>
			<details v-if="preview?.initialCw">
				<summary>{{ i18n.ts.hashtags }}</summary>
				<small>{{ preview.initialHashtags }}</small>
			</details>
		</template>
		<span v-else>{{ i18n.ts._communityDiscovery.eventDetails }}</span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { discussionLabel, discussionPost } from '@/utility/discussion-post.js';
import { eventTopic, eventChannel } from '@/utility/community-growth.js';
import { topicName, topicPath } from '@/utility/community-topics.js';
import { episodeTag, parseEpisode } from '@/utility/watchlist.js';

const props = defineProps<{ text: string; existing: boolean; ends: string }>();
const value = defineModel<string | null>({ required: true });
const labels = i18n.ts._communityGrowth;
const modes = { legacy: labels.legacy, album: i18n.ts._communityEvent.call, topic: i18n.ts._community.topic, work: i18n.ts._communityWorks.work, channel: i18n.ts.channel };
const [kind, id, part] = value.value?.split(':') ?? [];
const mode = ref<keyof typeof modes>(kind === 'topic' || kind === 'album' || kind === 'work' || kind === 'channel' ? kind : 'legacy');
const input = ref(kind === 'topic' || kind === 'album' ? id : '');
const number = ref(part ?? '');
const query = ref('');
type Work = entities.WorksSearchResponse[number];
type Row = { id: string; name: string; work?: Work };
const selected = shallowRef<Row>();
const rows = shallowRef<Row[]>();
const failed = ref(false);
const busy = ref(false);
let request = 0;

function change(key: keyof typeof modes) {
	if (key === mode.value) return;
	request++;
	value.value = key === 'legacy' ? null : '';
	mode.value = key;
	busy.value = failed.value = false;
	query.value = number.value = '';
	rows.value = selected.value = undefined;
}

function select(row: Row) {
	selected.value = row;
	number.value = '';
	rows.value = undefined;
}

function workRow(work: Work): Row {
	return { id: work.id, name: [work.title, work.year, work.categoryName, '#' + work.tag].filter(Boolean).join(' · '), work };
}

async function search(initial = false) {
	if (busy.value || (!initial && !query.value.trim())) return;
	const current = ++request;
	busy.value = true;
	failed.value = false;
	rows.value = undefined;
	try {
		if (initial) {
			const row = mode.value === 'work' ? workRow(await misskeyApi('works/show', { workId: id }))
				: await misskeyApi('channels/show', { channelId: id });
			if (request === current && !('isArchived' in row && row.isArchived)) selected.value = row;
		} else {
			const params = { query: query.value.trim(), limit: 10 };
			const results = mode.value === 'work' ? (await misskeyApi('works/search', params)).map(workRow)
				: await misskeyApi('channels/search', { ...params, type: 'nameAndDescription' });
			if (request === current) rows.value = results;
		}
	} catch {
		if (request === current) failed.value = true;
	} finally {
		if (request === current) busy.value = false;
	}
}

if (kind === 'work' || kind === 'channel') void search(true);
const target = computed(() => {
	if (mode.value === 'legacy') return null;
	if (mode.value === 'topic' || mode.value === 'album') {
		const topic = topicName(input.value);
		return topic && !/_ep[0-9]+$/.test(topic) ? mode.value + ':' + topic : '';
	}
	if (!selected.value) return '';
	if (mode.value === 'channel') return 'channel:' + selected.value.id;
	if (number.value && (!/^[1-9][0-9]{0,3}$/.test(number.value) || Number(number.value) > (selected.value.work?.episodes ?? 0))) return '';
	return 'work:' + selected.value.id + (number.value ? ':' + number.value : '');
});
watch(target, next => { value.value = next; });
const channel = computed(() => eventChannel(props.text, target.value));
const tag = computed(() => {
	const work = selected.value?.work;
	if (work) return number.value ? episodeTag(work.tag, Number(number.value)) : work.tag;
	return eventTopic(props.text, target.value);
});
const preview = computed(() => {
	const part = parseEpisode(tag.value ?? '');
	return tag.value ? discussionPost(tag.value, '', part?.work, part?.number) : null;
});
</script>

<style lang="scss" module>
.panel {
	padding: 14px;
	background: var(--MI_THEME-bg);
	border-radius: 12px;
	overflow-wrap: anywhere;
}

.preview {
	padding: 14px;
	border-radius: 12px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	line-height: 1.5;
	summary { cursor: pointer; font-size: 13px; }
	small { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
}
</style>
