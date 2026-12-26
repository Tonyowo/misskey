<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="failed || result?.categories.length" class="_panel _gaps_s" :class="$style.panel" :aria-busy="busy">
	<header>
		<h2><i class="ti ti-sparkles" aria-hidden="true"></i> {{ result?.cold ? kp.startHere : kp.forYou }}</h2>
		<button v-if="!failed && result && distinct.length > size" class="_button" :disabled="busy" @click="next">
			<i class="ti ti-refresh" aria-hidden="true"></i> {{ kp.nextBatch }}
		</button>
		<button v-if="result && !failed" class="_button" :aria-label="kp.tune" :title="kp.tune" :aria-expanded="editing" @click="editing = !editing">
			<i class="ti ti-adjustments" aria-hidden="true"></i>
		</button>
	</header>
	<div v-if="feedback" role="status" :class="$style.restore">
		<small>{{ feedback.message }}</small>
		<button v-if="feedback.undo" class="_button _link" :disabled="busy" @click="save(feedback.undo)">{{ kp.undoFeedback }}</button>
	</div>
	<MkError v-if="failed" @retry="load()"/>
	<template v-else-if="result">
		<div v-if="editing" class="_gaps_s" :class="$style.settings">
			<strong>{{ kp.tune }}</strong>
			<small>{{ kp.pickHint }}</small>
			<div v-for="row in result.categories" :key="row.id" role="group" :aria-label="catalogueName(row.id, row.name)" :class="$style.choice">
				<span>{{ catalogueName(row.id, row.name) }}</span>
				<button v-for="option in options" :key="option.value" class="_button" :aria-pressed="row.preference === option.value" :disabled="busy" @click="setCategory(row, option.value)">{{ option.label }}</button>
			</div>
			<details v-if="result.hidden.length">
				<summary>{{ kp.hiddenPicks }} · {{ result.hidden.length }}{{ result.hiddenMore ? '+' : '' }}</summary>
				<div v-for="item in result.hidden" :key="item.id" :class="$style.restore">
					<span class="_nowrap">{{ item.title }}</span>
					<button class="_button _link" :disabled="busy" @click="save({ action: 'restore', workId: item.id })">{{ i18n.ts.restore }}</button>
				</div>
				<button v-if="result.hiddenMore" class="_button _link" :disabled="busy" @click="loadMoreHidden">{{ i18n.ts.showMore }}</button>
			</details>
		</div>
		<template v-else-if="starter">
			<small>{{ kp.chooseKinds }}</small>
			<div :class="$style.chips">
				<button v-for="row in result.categories" :key="row.id" class="_button" :disabled="busy" :aria-pressed="row.preference === 'prefer'" @click="setCategory(row, row.preference === 'prefer' ? 'normal' : 'prefer')">
					<i class="ti" :class="row.preference === 'prefer' ? 'ti-check' : 'ti-plus'" aria-hidden="true"></i> {{ catalogueName(row.id, row.name) }}
				</button>
			</div>
		</template>
		<div v-if="shown.length" :class="$style.grid">
			<div v-for="item in shown" :key="item.id" :class="$style.tile" :data-scroll-anchor="'pick-' + item.id">
				<MkA :to="'/works/' + item.id">
					<XCover :work="item" :class="$style.cover"/>
					<div>
						<strong :title="item.title">{{ item.title }}</strong>
						<small><b v-if="item.count">★ {{ item.average.toFixed(1) }}</b> {{ catalogueName(item.category, item.categoryName) }}</small>
						<small :class="$style.reason" :title="reason(item)">{{ reason(item) }}</small>
					</div>
				</MkA>
				<MkWorkInterest :work="item"/>
				<button class="_button" :class="$style.feedback" :disabled="busy" :aria-label="fmt.pickFeedback({ title: item.title })" @click="menu($event, item)"><i class="ti ti-dots" aria-hidden="true"></i></button>
			</div>
		</div>
		<small v-else>{{ kp.noPicks }}</small>
	</template>
</section>
</template>

<script setup lang="ts">
import { catalogueName } from '@/utility/interest-directory.js';
import { computed, watch, onActivated, onDeactivated, onMounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkWorkInterest from '@/components/MkWorkInterest.vue';
import XCover from './kuping-cover.vue';

type Result = entities.WorksRecommendationsResponse;
type Item = Result['items'][number];
type Category = Result['categories'][number];
type Change = entities.WorksPreferenceRequest;
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const options = [
	{ value: 'prefer', label: kp.moreKind },
	{ value: 'normal', label: i18n.ts.default },
	{ value: 'less', label: kp.lessLabel },
] as const;
const size = 3;
const offset = ref(0);
const result = shallowRef<Result>();
const props = defineProps<{ hotIds: string[] }>();
const distinct = computed(() => {
	const items = result.value?.items ?? [];
	return items.filter(item => !props.hotIds.includes(item.id));
});
const shown = computed(() => distinct.value.slice(offset.value, offset.value + size));
watch(distinct, items => {
	if (offset.value >= items.length) offset.value = 0;
});
const feedback = shallowRef<{ message: string; undo?: Change }>();
const editing = ref(false);
const starter = ref(false);
const busy = ref(false);
const failed = ref(false);
let returning = false;

function reason(item: Item) {
	switch (item.reason) {
		case 'following': return kp.whyFollowing;
		case 'peer': return kp.whyPeer;
		case 'similar': return fmt.whySimilar({ title: item.because });
		case 'interest': return kp.whyInterest;
		case 'gem': return kp.whyGem;
		case 'featured': return kp.featured;
		default: return kp.whyDiscover;
	}
}

function next() {
	if (!result.value) return;
	offset.value = offset.value + size < distinct.value.length ? offset.value + size : 0;
}

async function load() {
	if (busy.value) return;
	busy.value = true;
	try {
		const data = await misskeyApi('works/recommendations', {}, undefined, AbortSignal.timeout?.(15000));
		if (!result.value) starter.value = data.cold;
		result.value = data;
		offset.value = Math.min(offset.value, Math.max(0, Math.floor((distinct.value.length - 1) / size) * size));
		failed.value = false;
	} catch {
		failed.value = true;
	} finally {
		busy.value = false;
	}
}

async function loadMoreHidden() {
	const current = result.value;
	if (busy.value || !current?.hiddenMore) return;
	busy.value = true;
	try {
		const page = await misskeyApi('works/recommendations', { hiddenOffset: current.hidden.length }, undefined, AbortSignal.timeout?.(15000));
		const ids = new Set(current.hidden.map(item => item.id));
		result.value = { ...current, hidden: [...current.hidden, ...page.hidden.filter(item => !ids.has(item.id))], hiddenMore: page.hiddenMore };
	} catch {
		os.alert({ type: 'error', text: i18n.ts.error });
	} finally {
		busy.value = false;
	}
}

async function save(change: Change, undo?: Change) {
	if (busy.value) return;
	busy.value = true;
	try {
		await misskeyApi('works/preference', change, undefined, AbortSignal.timeout?.(15000));
		feedback.value = { message: change.action === 'hide' ? kp.skipped : change.action === 'less' ? kp.lessSaved : kp.preferSaved, undo };
		if (change.category) offset.value = 0;
	} catch {
		os.alert({ type: 'error', text: i18n.ts.error });
		return;
	} finally {
		busy.value = false;
	}
	await load();
}

function setCategory(row: Category, action: Category['preference']) {
	if (row.preference === action) return;
	void save({ action, category: row.id }, { action: row.preference, category: row.id });
}

function menu(event: MouseEvent, item: Item) {
	const row = result.value?.categories.find(category => category.id === item.category);
	os.popupMenu([{
		icon: 'ti ti-eye-off',
		text: kp.skipTitle,
		action: () => save({ action: 'hide', workId: item.id }, { action: 'restore', workId: item.id }),
	}, row && row.preference !== 'less' ? {
		icon: 'ti ti-minus',
		text: fmt.lessKind({ name: catalogueName(row.id, row.name) }),
		action: () => setCategory(row, 'less'),
	} : null], event.currentTarget, { menuTitle: item.title });
}

onMounted(load);
onDeactivated(() => returning = true);
onActivated(() => {
	if (returning) {
		feedback.value = undefined;
		void load();
	}
	returning = false;
});
</script>

<style lang="scss" module>
.panel {
	container-type: inline-size;
	padding: clamp(14px, 3vw, 21px);
	header, .restore, .choice {
		display: flex;
		align-items: center;
		gap: 6px;
		> :first-child { margin-right: auto; }
		button { flex: none; min-height: 38px; padding-inline: 5px; font-size: 14px; }
	}
	h2 { margin-block: 0; font-size: 1.14rem; }
	header i { color: var(--MI_THEME-accent); }
	header button:last-child { font-size: 19px; min-width: 38px; }
	small { display: block; font-size: 13px; line-height: 1.55; }
}
.settings { padding-bottom: 10px; border-bottom: 1px solid var(--MI_THEME-divider); }
.choice, .chips {
	button { padding: 6px 12px; min-height: 36px; font-size: 14px; border-radius: 20px; background: var(--MI_THEME-bg); }
	button[aria-pressed=true] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); font-weight: 600; }
}
.choice span { overflow-wrap: anywhere; font-size: 14px; }
.chips { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: thin; button { flex: none; } }
.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.tile {
	display: flex;
	flex-direction: column;
	gap: 9px;
	position: relative;
	a { display: flex; align-items: center; gap: 10px; }
	a > div { min-width: 0; }
	strong, .reason {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	strong { font-size: 15px; margin-bottom: 4px; }
	b { color: color-mix(in srgb, var(--MI_THEME-fg) 42%, #f59e0b); }
	.reason { margin-top: 4px; opacity: .84; }
	> button:not(.feedback) { margin-top: auto; }
	.feedback {
		position: absolute;
		top: 0;
		left: 0;
		width: 38px;
		height: 38px;
		display: grid;
		place-items: center;
		i { color: #fff; background: rgb(0 0 0 / 62%); border-radius: 16px; padding: 3px 5px; }
	}
}
.cover { width: 42%; flex: none; }
@container (max-width: 570px) {
	.grid { gap: 10px; }
	.tile {
		a { display: block; }
		strong { font-size: 14px; margin-top: 8px; }
		.cover { width: 100%; aspect-ratio: .704; }
	}
}
</style>
