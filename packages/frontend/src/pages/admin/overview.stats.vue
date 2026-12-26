<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section :class="$style.summary">
	<header>
		<div>
			<strong>{{ i18n.ts._communityGuide.stats }}</strong>
			<small>{{ i18n.ts._communityPanel.localTotals }}</small>
		</div>
		<button type="button" class="_button" :aria-label="i18n.ts.reload" :disabled="loading || loadingTotals" @click="refresh"><i class="ti ti-refresh" aria-hidden="true"></i></button>
	</header>
	<dl :class="$style.totals" :aria-busy="loadingTotals">
		<div>
			<dt><i class="ti ti-users" aria-hidden="true"></i>{{ i18n.ts._charts.usersTotal }}</dt>
			<dd>{{ totals?.users.toLocaleString() ?? '—' }}</dd>
		</div>
		<div>
			<dt><i class="ti ti-notes" aria-hidden="true"></i>{{ i18n.ts._charts.notesTotal }}</dt>
			<dd>{{ totals?.notes.toLocaleString() ?? '—' }}</dd>
			<small>{{ i18n.ts._communityPanel.postsIncluded }}</small>
		</div>
	</dl>
	<button v-if="!loadingTotals && !totals" type="button" class="_textButton" @click="loadTotals">{{ i18n.ts._viewFeedback.failed }} · {{ i18n.ts.retry }}</button>
	<div :class="$style.period">
		<strong>{{ labels.live }}</strong>
		<small v-if="week">{{ week.start }} – {{ week.end }}</small>
	</div>
	<MkError v-if="failed" @retry="load(true)"/>
	<MkLoading v-else-if="week === undefined || (loading && !week)"/>
	<small v-else-if="!week" role="status">{{ i18n.ts.nothing }}</small>
	<template v-else>
		<div :class="$style.grid">
			<div v-for="item in cards" :key="item.title" :class="$style.card">
				<span><i :class="item.icon" aria-hidden="true"></i>{{ item.title }}</span>
				<div><b>{{ item.data.value }}</b> <small>{{ item.data.fraction }}</small></div>
			</div>
		</div>
		<footer>
			<small>{{ labels.privacy }}</small>
			<MkA class="_link" to="/admin/community-pulse">{{ labels.title }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</footer>
	</template>
</section>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, shallowRef } from 'vue';
import { loadPulse } from './load-pulse.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { metric } from '@/utility/community-comparison.js';
import type { Period } from '@/utility/community-comparison.js';
import { i18n } from '@/i18n.js';

const labels = i18n.ts._communityPulse;
const week = shallowRef<Period | null>();
const failed = ref(false);
const loading = ref(false);
const cards = computed(() => {
	const row = week.value;
	if (!row) return [];
	return [
		{ title: labels.signups, icon: 'ti ti-user-plus', data: metric(row.signups) },
		{ title: labels.activation, icon: 'ti ti-user-check', data: metric(row.activated, row.mature) },
		{ title: labels.answer, icon: 'ti ti-messages', data: metric(row.answered, row.first) },
		{ title: labels.reading, icon: 'ti ti-eye', data: metric(row.read, row.eligible) },
	];
});

async function load(fresh = false) {
	if (loading.value) return;
	loading.value = true;
	failed.value = false;
	try {
		// Two completed comparison periods precede the current Shanghai week.
		const rows = await loadPulse(fresh);
		week.value = rows[2] ?? null;
		failed.value = rows.length > 0 && !week.value;
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

const totals = shallowRef<{ users: number; notes: number } | null>(null);
const loadingTotals = ref(false);

async function loadTotals() {
	if (loadingTotals.value) return;
	loadingTotals.value = true;
	try {
		// usersCount and notesCount also include remote accounts and posts.
		const { originalUsersCount: users, originalNotesCount: notes } = await misskeyApi('stats', {});
		// A signed-in administrator implies at least one local user. Charts
		// can return an all-zero sample before the first aggregation.
		totals.value = Number.isSafeInteger(users) && users > 0 && Number.isSafeInteger(notes) && notes >= 0 ? { users, notes } : null;
	} catch {
		totals.value = null;
	} finally {
		loadingTotals.value = false;
	}
}

function refresh() {
	void loadTotals();
	void load(true);
}

onMounted(loadTotals);
onMounted(load);
</script>

<style lang="scss" module>
.summary {
	header, header > div, .period, footer {
		display: flex;
		align-items: center;
		gap: 6px 12px;
		flex-wrap: wrap;
	}

	header { flex-wrap: nowrap; }
	header strong, .period strong { font-size: 1.08rem; }
	header button {
		margin-inline-start: auto;
		flex: 0 0 44px;
		height: 44px;
		border-radius: 50%;
		color: var(--MI_THEME-accent);
		&:hover { background: var(--MI_THEME-accentedBg); }
	}

	footer { justify-content: space-between; font-size: .94rem; }
	small { color: var(--home-muted, var(--MI_THEME-fg)); font-size: .88rem; }
}

.totals {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 10px;
	margin: 4px 0 16px;

	> div {
		padding: 14px;
		border-radius: 12px;
		background: var(--MI_THEME-accentedBg);
		overflow-wrap: anywhere;
	}

	dt { display: flex; gap: 6px; align-items: center; }
	i { font-size: 1.2rem; color: var(--MI_THEME-accent); }
	dd { margin: 6px 8px 0 0; display: inline-block; font-weight: 700; font-size: 1.65rem; font-variant-numeric: tabular-nums; }
	small { display: inline-block; }
	@container adminForm (max-width: 440px) {
		> div { padding: 11px 10px; }
		dd { display: block; font-size: 1.45rem; }
	}
}

.period { padding-top: 8px; }

.grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	margin: 8px 0 14px;
	gap: 10px;
	@container adminForm (min-width: 690px) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}

.card {
	padding: 14px 12px;
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	overflow-wrap: anywhere;
	span { display: flex; align-items: center; gap: 6px; font-size: .92rem; }
	i { color: var(--MI_THEME-accent); font-size: 1.15rem; }
	div { margin-top: 8px; font-variant-numeric: tabular-nums; }
	b { font-size: 1.38rem; }
	@container adminForm (max-width: 380px) { padding: 12px 8px; }
}
</style>
