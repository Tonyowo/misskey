<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel" :class="$style.panel">
	<div v-if="$i?.canPublishSubtitles" :class="$style.tools">
		<MkA v-if="workId" to="/works/subtitles/manage">{{ l.manage }}</MkA>
		<button class="_button" :class="feed.pill" @click="start"><i class="ti ti-plus" aria-hidden="true"></i> {{ l.publish }}</button>
	</div>
	<div v-if="!workId" :class="feed.tabs">
		<button v-for="key in states" :key="key" class="_button" :aria-pressed="state === key" @click="state = key">{{ l[key] }}</button>
	</div>
	<article v-for="row in rows" :key="row.id" :class="$style.row">
		<MkA :class="$style.info" :to="base + (workId ? row.id : 'edit/' + row.id)">
			<MkAvatar v-if="workId" :user="row.user" :class="$style.avatar" :link="false"/>
			<XCover v-else :work="row.work" :class="$style.cover"/>
			<div class="_gaps_s">
				<strong><MkUserName v-if="workId" :user="row.user"/><template v-else>{{ row.work.title }}</template></strong>
				<span>{{ row.language }} · {{ row.format }} · {{ row.source }}</span>
				<small>{{ row.latest ? i18n.tsx._watchlist.episode({ n: row.latest }) : l.batch }} · <MkTime :time="row.updatedAt"/></small>
			</div>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<div v-if="!workId && row.state === 'public'" :class="$style.tools">
			<MkA :to="base + row.id">{{ l.detail }}</MkA>
			<button class="_textButton" :disabled="busy" @click="hide(row)">{{ l.hide }}</button>
		</div>
	</article>
	<MkError v-if="failed" @retry="load"/>
	<MkLoading v-else-if="busy"/>
	<div v-else-if="!rows.length" :class="$style.empty">{{ l.empty }}</div>
	<button v-else-if="more" class="_textButton" @click="load">{{ i18n.ts.loadMore }}</button>
</section>
</template>

<script lang="ts" setup>
import { onActivated, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { useRouter } from '@/router.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import XCover from './kuping-cover.vue';
import feed from './community-feed.module.scss';

const props = defineProps<{ workId?: string; drafts?: boolean }>();
const router = useRouter();
const base = '/works/subtitles/';
const l = i18n.ts._subtitles;
const states = ['public', 'draft', 'hidden'] as const;
const state = ref<typeof states[number]>(props.drafts ? 'draft' : 'public');
const rows = shallowRef<entities.WorksSubtitlesResponse>([]);
const busy = ref(false);
const failed = ref(false);
const more = ref(false);
let request: AbortController | undefined;

async function load() {
	if (busy.value) return;
	const current = request = new AbortController();
	busy.value = true;
	failed.value = false;
	try {
		const result = await misskeyApi('works/subtitles', {
			workId: props.workId, mine: !props.workId, state: state.value, offset: rows.value.length,
		}, undefined, current.signal);
		if (current.signal.aborted) return;
		more.value = result.length === 20;
		rows.value = [...rows.value, ...result.filter(item => !rows.value.some(row => row.id === item.id))];
	} catch {
		if (!current.signal.aborted) failed.value = true;
	} finally {
		if (!current.signal.aborted) busy.value = false;
	}
}

function reload() {
	request?.abort();
	busy.value = false;
	rows.value = [];
	void load();
}

async function hide(row: entities.WorksSubtitlesResponse[number]) {
	if ((await os.confirm({ type: 'warning', text: l.confirmHide })).canceled) return;
	try {
		await os.apiWithDialog('works/save-subtitle', { workId: row.work.id, id: row.id, revision: row.revision, state: 'hidden' });
		reload();
	} catch { /* shown by apiWithDialog */ }
}

async function start() {
	if (props.workId) return router.push('/works/subtitles/new/:workId', { params: { workId: props.workId } });
	const result = await os.inputText({ title: l.choose });
	if (result.canceled || !result.result?.trim()) return;
	const works = await os.apiWithDialog('works/search', { query: result.result.trim(), limit: 20 }).catch(() => null);
	if (!works) return;
	if (!works.length) return os.alert({ type: 'info', text: i18n.ts.nothing });
	const chosen = await os.select({ title: l.choose, items: works.map(w => ({ label: w.title + (w.year ? ' · ' + w.year : ''), value: w.id })) });
	if (!chosen.canceled && chosen.result) router.push('/works/subtitles/new/:workId', { params: { workId: chosen.result } });
}

watch(state, reload, { immediate: true });
onActivated(() => { if (!busy.value) reload(); });
onBeforeUnmount(() => request?.abort());
</script>

<style lang="scss" module>
.panel { padding: 0 20px; }
.tools {
	display: flex;
	align-items: center;
	justify-content: end;
	gap: 20px;
	min-height: 48px;
	color: var(--MI_THEME-accent);
	font-size: .93em;
}
.row, .tools + div { border-top: 1px solid var(--MI_THEME-divider); }
.row:first-child { border: 0; }
.info {
	display: flex;
	align-items: center;
	gap: 14px;
	padding: 18px 0;
	overflow-wrap: anywhere;
	> i { margin-left: auto; }
	span, small { color: var(--MI_THEME-fg); }
	small { opacity: .75; }
}
.avatar.avatar { width: 44px; height: 44px; flex: none; }
.cover { width: 54px; flex: none; }
.empty { padding: 40px 0; text-align: center; opacity: .75; }
</style>
