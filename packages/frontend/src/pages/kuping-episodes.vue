<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel" :class="$style.card">
	<div :class="$style.row">
		<h2><i class="ti ti-calendar-event" aria-hidden="true"></i> {{ labels.discuss }}</h2>
		<button type="button" class="_button" :class="$style.more" :aria-expanded="expanded" @click="toggle">
			{{ work.total ? fmt.expandEpisodes({ n: count }) : i18n.ts.all }} <i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
		</button>
	</div>
	<div v-if="watchFailed" role="alert">{{ i18n.ts._community.topicSyncError }} <button class="_textButton" @click="refreshProgress">{{ i18n.ts.retry }}</button></div>
	<div v-if="$i" :class="$style.row">
		<strong>{{ watched ? fmt.throughEpisode({ n: watched }) : labels.notStarted }}</strong>
		<button type="button" class="_textButton" :disabled="disabled" :aria-expanded="editing" @click="edit">{{ kp.editProgress }} <i class="ti ti-chevron-down" aria-hidden="true"></i></button>
	</div>
	<progress v-if="$i" :value="watched" :max="Math.max(count, watched)" :aria-label="labels.progress"></progress>
	<div v-if="editing && current" :class="$style.row">
		<button type="button" class="_textButton" :disabled="disabled" @click="mark(0)">{{ labels.notStarted }}</button>
		<button type="button" class="_textButton" :disabled="disabled" @click="stop">{{ labels.stop }}</button>
	</div>
	<select v-if="expanded && count > pageSize" :value="page" :aria-label="kp.episodeRange" @change="select(Number(($event.target as HTMLSelectElement).value) * pageSize + 1)">
		<option v-for="p in Math.ceil(count / pageSize)" :key="p" :value="p - 1">{{ (p - 1) * pageSize + 1 }} – {{ Math.min(count, p * pageSize) }}</option>
	</select>
	<div ref="strip" :class="[$style.strip, expanded && $style.grid]">
		<button v-for="n in numbers" :key="n" type="button" class="_button" :aria-label="i18n.tsx._watchlist.episode({ n })" :aria-pressed="selected === n" :class="{ [$style.seen]: n <= watched }" @click="select(n)">{{ n }}</button>
	</div>
	<div aria-live="polite" :class="$style.meta">
		<strong>{{ i18n.tsx._watchlist.episode({ n: selected }) }}</strong>
		<template v-if="info.title">
			<span v-if="showTitle || selected <= watched || current?.protect === false">{{ info.title }}</span>
			<button v-else type="button" class="_textButton" @click="showTitle = true">{{ kp.revealTitle }}</button>
		</template>
		<small>{{ kp[info.state] }} <time v-if="info.day" :datetime="info.day">{{ info.day }}</time></small>
	</div>
	<div :class="$style.controls">
		<button v-if="info.canMark && selected !== watched" type="button" class="_textButton" :disabled="disabled" @click="mark(selected)"><i class="ti ti-check" aria-hidden="true"></i> {{ labels.watched }}</button>
		<label v-if="current" :class="$style.protect">
			<input type="checkbox" :disabled="disabled" :checked="current.protect" @change="saveProgress(work.tag, { ...current, protect: !current.protect })"/>
			{{ labels.protect }}
		</label>
		<button v-else-if="$i" class="_textButton" :disabled="disabled" @click="mark(0)"><i class="ti ti-plus" aria-hidden="true"></i> {{ work.category === 'tv' ? labels.drama : labels.anime }}</button>
		<MkA :to="topicPath(episodeTag(work.tag, selected))" class="_link">{{ kp.goDiscuss }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, nextTick, onActivated, ref, useTemplateRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { confirm } from '@/os.js';
import { pleaseLogin } from '@/utility/please-login.js';
import { topicPath } from '@/utility/community-topics.js';
import { episodeInfo, episodeTag } from '@/utility/watchlist.js';
import { progressLoading, watchlist, refreshProgress, savingProgress, saveProgress, watchFailed } from '@/composables/use-watchlist.js';

const props = defineProps<{ work: entities.WorksShowResponse; count: number; today: string }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const labels = i18n.ts._watchlist;
const current = computed(() => watchlist.value?.get(props.work.tag));
const watched = computed(() => current.value?.watched ?? 0);
const disabled = computed(() => !!$i && (savingProgress.value || progressLoading.value || !watchlist.value || watchFailed.value));
const strip = useTemplateRef('strip');
const pageSize = 60;
const expanded = ref(false);
const editing = ref(false);
const showTitle = ref(false);
const choice = ref<number>();
const selected = computed(() => Math.min(props.count, choice.value ?? Math.max(watched.value, 1)));
const info = computed(() => episodeInfo(props.work, selected.value, props.today));
const page = computed(() => Math.floor((selected.value - 1) / pageSize));
const numbers = computed(() => {
	const start = expanded.value ? page.value * pageSize + 1 : Math.max(1, Math.min(selected.value - 2, props.count - 11));
	return Array.from({ length: Math.min(expanded.value ? pageSize : 12, props.count - start + 1) }, (_, i) => start + i);
});
refreshProgress();
onActivated(refreshProgress);
watch([numbers, selected, expanded, strip], () => {
	if (expanded.value) return;
	void nextTick(() => {
		const rail = strip.value;
		const button = rail?.querySelector('[aria-pressed="true"]');
		if (!rail || !button) return;
		const item = button.getBoundingClientRect();
		const outer = rail.getBoundingClientRect();
		if (item.left < outer.left || item.right > outer.right) rail.scrollLeft += item.left - outer.left - 104;
	});
}, { flush: 'post', immediate: true });
watch(selected, () => {
	showTitle.value = false;
});

function select(n: number) {
	choice.value = n;
}

function edit() {
	editing.value = !editing.value;
	if (editing.value && !expanded.value) toggle();
	else if (!editing.value) expanded.value = false;
}

function toggle() {
	expanded.value = !expanded.value;
	if (!expanded.value) editing.value = false;
}

async function mark(n: number) {
	if (!await pleaseLogin() || disabled.value) return;
	await saveProgress(props.work.tag, { watched: n, protect: current.value?.protect ?? true });
	if (!watchFailed.value) {
		editing.value = false;
		expanded.value = false;
		choice.value = undefined;
	}
}

async function stop() {
	if ((await confirm({ type: 'warning', text: labels.confirm })).canceled) return;
	await saveProgress(props.work.tag, null);
	if (!watchFailed.value) editing.value = false;
}
</script>

<style lang="scss" module>
.card {
	padding: 12px clamp(15px, 3vw, 22px);
	font-size: 14px;
	overflow-wrap: anywhere;
	h2 { margin: 0; font-size: 16px; i { color: var(--MI_THEME-accent); } }
	button, a, select { min-height: 40px; }
	select { color: inherit; background: var(--MI_THEME-bg); border: 1px solid var(--MI_THEME-divider); padding-inline: 10px; border-radius: 10px; }
	progress {
		display: block;
		width: 100%;
		height: 6px;
		border: 0;
		border-radius: 6px;
		background: var(--MI_THEME-divider);
		appearance: none;
		overflow: hidden;
		&::-webkit-progress-bar { background: transparent; }
		&::-webkit-progress-value { background: var(--MI_THEME-accent); }
		&::-moz-progress-bar { background: var(--MI_THEME-accent); }
	}
	a { display: inline-flex; align-items: center; margin-left: auto; }
}
.controls, .row, .meta, .protect { display: flex; align-items: center; flex-wrap: wrap; gap: 0 8px; min-height: 34px; }
.row { justify-content: space-between; }
.protect, .more, .meta small { color: var(--home-muted, var(--MI_THEME-fg)); font-size: 13px; }
.protect { min-height: 40px; cursor: pointer; }
.controls {
	gap: 0 14px;
	label { order: -1; }
	a { color: var(--MI_THEME-accent); }
}
@media (max-width: 600px) {
	.controls:has(button) label { flex-basis: 100%; }
}
.protect input { accent-color: var(--MI_THEME-accent); }
.meta small { margin-inline-start: auto; }
.strip {
	display: flex;
	gap: 8px;
	overflow-x: auto;
	margin: 10px 0 2px;
	scroll-snap-type: x proximity;
	scrollbar-width: thin;
	padding: 2px;
	button {
		flex: 0 0 max(44px, calc((100% - 88px) / 12));
		scroll-snap-align: start;
		min-width: 44px;
		padding-inline: 5px;
		border-radius: 10px;
		font-weight: 600;
		background: var(--MI_THEME-bg);
		&.seen, &:hover { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); }
		&[aria-pressed=true] { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); }
	}
}
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); }
</style>
