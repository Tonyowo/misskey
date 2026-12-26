<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div v-if="iAmModerator" class="_spacer _gaps" :class="$style.page" style="--MI_SPACER-w: 900px;">
		<header :class="$style.tabs">
			<button v-for="tab in tabs" :key="tab" type="button" class="_button" :disabled="saving || loading || !rows.length" :aria-pressed="view === tab" @click="view = tab">{{ labels[tab] }}</button>
			<button type="button" class="_button" :class="$style.refresh" :aria-label="i18n.ts.reload" :disabled="loading || saving" @click="refresh"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		</header>
		<MkError v-if="failed" @retry="reload(true)"/>
		<MkLoading v-else-if="loading"/>
		<MkResult v-else-if="!rows.length" type="empty" :text="i18n.ts.nothing"/>
		<template v-else>
			<div :class="$style.period">
				<h2 v-if="view === 'compare'">{{ columns[1].start }} – {{ columns[0].end }}</h2>
				<select v-else :value="week" :class="$style.select" :disabled="saving" :aria-label="labels.weekly" @change="changeWeek">
					<option v-for="(item, index) in rows.slice(2)" :key="item.start" :value="index + 2">{{ index === 0 ? labels.live + ' · ' : '' }}{{ item.start }} – {{ item.end }}</option>
				</select>
				<small>{{ labels.subtitle }}</small>
			</div>
			<div v-if="view === 'compare'" :class="[$style.message, { [$style.warn]: verdict === 'warning' }]">
				<i :class="verdict === 'warning' ? 'ti ti-alert-triangle' : 'ti ti-info-circle'" aria-hidden="true"></i>
				<span>{{ labels[verdict] }}</span>
				<MkA v-if="verdict === 'warning'" to="/admin/abuses" class="_link">{{ i18n.ts.abuseReports }}</MkA>
			</div>
			<section v-for="group in groups" :key="group.title" class="_panel" :class="$style.panel">
				<div :class="$style.heading">
					<h3><i :class="group.icon"></i> {{ group.title }}</h3>
					<MkA v-if="group.to" :to="group.to" class="_link">{{ group.link }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				</div>
				<div :class="[$style.grid, { [$style.single]: view === 'weekly' }]">
					<template v-if="view === 'compare'">
						<span></span>
						<small v-for="(item, index) in columns" :key="item.start">{{ index === 0 ? labels.current : labels.base }}<br/>{{ range(item) }}</small>
					</template>
					<template v-for="entry in group.items" :key="entry.label">
						<span>{{ entry.label }}</span>
						<div v-for="(cell, i) in entry.cells" :key="i" :class="[$style.cell, { [$style.main]: i === 0 }]">
							<b>{{ cell.value }}</b>
							<small v-if="cell.fraction">{{ cell.fraction }}</small>
							<div v-if="cell.percent" :class="$style.bar"><div :style="{ width: cell.percent + '%' }"></div></div>
						</div>
					</template>
				</div>
			</section>
			<details class="_panel" :class="$style.panel">
				<summary>{{ labels.rules }} · v{{ columns[0].version }}</summary>
				<p>{{ labels.rule1 }}</p><p>{{ labels.rule2 }}</p><p>{{ labels.rule3 }}</p>
			</details>
			<small>{{ labels.privacy }}</small>
			<section v-if="view === 'weekly'" class="_panel _gaps" :class="$style.panel">
				<h3><i class="ti ti-notes"></i> {{ labels.record }} · {{ rows[week].start }}</h3>
				<div :class="$style.fields">
					<MkInput v-model="minutes" :disabled="saving" type="number" :min="0"><template #label>{{ labels.cost }}</template></MkInput>
					<MkInput v-model="sampled" :disabled="saving" type="number" :min="0"><template #label>{{ labels.sampled }}</template></MkInput>
					<MkInput v-model="valid" :disabled="saving" type="number" :min="0"><template #label>{{ labels.valid }}</template></MkInput>
				</div>
				<div class="_buttons" :class="$style.choices">
					<MkButton v-for="key in decisions" :key="key" small rounded :disabled="saving" :primary="decision === key" @click="decision = key">{{ labels[key] }}</MkButton>
				</div>
				<MkTextarea v-model="memo" :disabled="saving" :maxlength="500"><template #label>{{ labels.memo }}</template></MkTextarea>
				<p v-if="saveError" role="alert">{{ labels.saveError }}</p>
				<MkButton primary rounded :disabled="saving || !canSave" @click="save">{{ i18n.ts.save }}</MkButton>
			</section>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import { i18n } from '@/i18n.js';
import { iAmModerator } from '@/i.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { loadPulse } from './load-pulse.js';
import { assessment, metric } from '@/utility/community-comparison.js';
import type { Period } from '@/utility/community-comparison.js';
import * as os from '@/os.js';

const labels = i18n.ts._communityPulse;
const tabs = ['compare', 'weekly'] as const;
const decisions = ['observe', 'keep', 'adjust', 'pause'] as const;
const view = ref<typeof tabs[number]>('compare');
const rows = shallowRef<Period[]>([]);
const week = ref(2);
const loading = ref(true);
const failed = ref(false);
const saving = ref(false);
const saveError = ref(false);
const decision = ref<typeof decisions[number]>('observe');
const memo = ref('');
const minutes = ref(0);
const sampled = ref(0);
const valid = ref(0);
const canSave = computed(() => memo.value.trim() && memo.value.length <= 500 && [minutes.value, sampled.value, valid.value].every(n => Number.isInteger(n) && n >= 0) && valid.value <= sampled.value && sampled.value <= 100000 && minutes.value <= 1000000);
const columns = computed(() => view.value === 'compare' ? [rows.value[1], rows.value[0]] : [rows.value[week.value]]);
const verdict = computed(() => assessment(rows.value[0], rows.value[1]));

function range(row: Period) {
	return row.start.slice(5).replace('-', '/') + '–' + row.end.slice(5).replace('-', '/');
}

function row(label: string, get: (period: Period) => ReturnType<typeof metric>) {
	return { label, cells: columns.value.map(get) };
}

const groups = computed(() => [{
	title: labels.newcomers, icon: 'ti ti-users', items: [
		row(labels.activation, r => metric(r.activated, r.mature)),
		row(labels.answer, r => metric(r.answered, r.first)),
		row(labels.reading, r => metric(r.read, r.eligible)),
		row(labels.opened, r => metric(r.opened, r.eligible)),
		row(labels.posted, r => metric(r.posted, r.eligible)),
		row(labels.quiet, r => metric(r.first != null && r.answered != null ? r.first - r.answered : null)),
		row(labels.signups, r => metric(r.signups)),
	],
}, {
	title: labels.quality, icon: 'ti ti-chart-line', items: [
		row(labels.reach, r => metric(r.impressions)),
		row(labels.diversity, r => metric(r.authors, r.batches, 1)),
		row(labels.overlap, r => metric(r.overlaps, r.impressions)),
		row(labels.hides, r => metric(r.hides, r.impressions, 1000)),
		row(labels.reports, r => metric(r.reports, r.impressions, 1000)),
	],
}, {
	title: labels.events, icon: 'ti ti-palette', to: '/admin/announcements', link: i18n.ts.announcements, items: [
		row(labels.entries, r => metric(r.entries)),
		row(labels.shown, r => metric(r.shown)),
		row(labels.withdrawn, r => metric(r.withdrawn)),
		row(labels.disputes, r => metric(r.disputes)),
	],
}, {
	title: labels.safety, icon: 'ti ti-shield-check',
	to: view.value === 'compare' && verdict.value === 'warning' ? undefined : '/admin/abuses',
	link: i18n.ts.abuseReports, items: [
		row(labels.received, r => metric(r.filed)),
		row(labels.handled, r => metric(r.resolved, r.filed)),
		row(labels.reviewed, r => metric(r.reviewed)),
		row(labels.changed, r => metric(r.changed)),
		row(labels.satisfied, r => metric(r.helpful, r.rated)),
		row(labels.cost, r => metric(r.minutes)),
		...(view.value === 'weekly' ? [row(labels.audit, r => metric(r.valid, r.sampled))] : []),
	],
}]);

watch([rows, week], () => {
	const data = rows.value[week.value];
	if (!data) return;
	saveError.value = false;
	decision.value = decisions.find(item => item === data.decision) ?? 'observe';
	minutes.value = data.minutes ?? 0;
	sampled.value = data.sampled ?? 0;
	valid.value = data.valid ?? 0;
	memo.value = data.memo;
});

async function canDiscard() {
	const data = rows.value[week.value];
	if (!data || (memo.value === data.memo && minutes.value === (data.minutes ?? 0) &&
		sampled.value === (data.sampled ?? 0) && valid.value === (data.valid ?? 0) &&
		decision.value === (data.decision || 'observe'))) return true;
	return !(await os.confirm({ type: 'warning', text: i18n.ts._imageEffector.discardChangesConfirm, okText: i18n.ts.discard })).canceled;
}

async function changeWeek(event: Event) {
	const select = event.target as HTMLSelectElement;
	const next = Number(select.value);
	select.value = String(week.value);
	if (await canDiscard()) week.value = next;
}

async function refresh() {
	if (await canDiscard()) await reload(true);
}

async function reload(fresh = false) {
	if (!iAmModerator) return;
	loading.value = true;
	failed.value = false;
	try {
		const selected = rows.value[week.value]?.start;
		const result = await loadPulse(fresh);
		// The first two rows are comparison periods. Week indices shift every Monday.
		failed.value = result.length > 0 && result.length < 3;
		rows.value = failed.value ? [] : result;
		week.value = Math.max(2, result.findIndex((item, index) => index >= 2 && item.start === selected));
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

async function save() {
	if (saving.value || !canSave.value) return;
	saving.value = true;
	saveError.value = false;
	const data = rows.value[week.value];
	try {
		const entry = {
			week: data.start, memo: memo.value.trim(), minutes: minutes.value, decision: decision.value,
			valid: valid.value, sampled: sampled.value, revision: data.revision ?? 0,
		};
		await misskeyApi('admin/community-review', entry, undefined, AbortSignal.timeout?.(15000));
		os.success();
		await reload(true);
	} catch {
		saveError.value = true;
	} finally {
		saving.value = false;
	}
}

onMounted(reload);
definePage(() => ({ title: labels.title, icon: 'ti ti-chart-line' }));
</script>

<style module lang="scss">
.page {
	container-type: inline-size;
	font-variant-numeric: tabular-nums;
	h2, h3 { margin: 0; }
	h2 { font-size: 20px; }
	h3 { font-size: 16px; }
	h3 i { color: var(--MI_THEME-accent); margin-right: 6px; }
	small { font-size: 12px; line-height: 1.6; }
	summary { cursor: pointer; font-weight: 600; }
	p { line-height: 1.7; font-size: 14px; }
}

.heading, .message, .tabs { display: flex; gap: 12px; align-items: center; }
.heading { justify-content: space-between; flex-wrap: wrap; }
.refresh {
	margin-inline-start: auto;
	flex: 0 0 44px;
	height: 44px;
	border-radius: 50%;
	color: var(--MI_THEME-accent);
	&:hover { background: var(--MI_THEME-accentedBg); }
}
.tabs {
	border-bottom: 1px solid var(--MI_THEME-divider);
	button { min-height: 44px; padding: 0 8px; font-weight: 600; }
	button[aria-pressed=true] { color: var(--MI_THEME-accent); box-shadow: inset 0 -3px var(--MI_THEME-accent); }
}

.period {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 12px;
	small { color: var(--home-muted, var(--MI_THEME-fg)); }
}

.message {
	border-radius: 14px;
	background: var(--MI_THEME-accentedBg);
	padding: 14px;
	line-height: 1.6;
	a { margin-left: auto; flex-shrink: 0; }
}

.warn { background: color-mix(in srgb, var(--MI_THEME-warn) 12%, var(--MI_THEME-panel)); }
.panel { padding: clamp(14px, 3cqw, 24px); border-radius: 16px; }
.grid {
	display: grid;
	grid-template-columns: 1.35fr 1fr 1fr;
	margin-top: 12px;
	align-items: stretch;
	> * { padding: 12px 8px; border-top: 1px solid var(--MI_THEME-divider); min-width: 0; overflow-wrap: anywhere; }
	> span { display: flex; align-items: center; }
	> small { text-align: right; }
}

.single { grid-template-columns: 1.5fr 1fr; }
.cell {
	text-align: right;
	b { display: block; font-size: 17px; }
	small { display: block; opacity: .8; }
}

.main b { color: var(--MI_THEME-accent); }
.bar {
	height: 4px;
	border-radius: 9px;
	background: var(--MI_THEME-divider);
	margin-top: 5px;
	overflow: hidden;
	div { height: 100%; background: var(--MI_THEME-fg); opacity: .4; }
}

.main .bar div { background: var(--MI_THEME-accent); opacity: 1; }
.fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.select { padding: 12px; background: var(--MI_THEME-bg); color: inherit; border: 1px solid var(--MI_THEME-divider); border-radius: 12px; max-width: 100%; box-sizing: border-box; font: inherit; }
@container (max-width: 480px) {
	.grid > * { padding: 10px 2px; font-size: 13px; }
	.grid > small { font-size: 11px; }
	.message { font-size: 13px; gap: 8px; align-items: center; }
	.fields { grid-template-columns: 1fr; }
	.choices { display: grid; grid-template-columns: 1fr 1fr; }
	.choices button { width: 100%; min-height: 40px; }
	.period h2 { font-size: 17px; }
	.select { width: 100%; }
}
</style>
