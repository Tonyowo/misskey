<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section :class="$style.summary">
	<header>
		<strong>{{ labels.live }}</strong>
		<small v-if="week">{{ week.start }} – {{ week.end }}</small>
		<button type="button" class="_button" :aria-label="i18n.ts.reload" :disabled="loading" @click="load(true)"><i class="ti ti-refresh" aria-hidden="true"></i></button>
	</header>
	<MkError v-if="failed" @retry="load(true)"/>
	<MkLoading v-else-if="!week"/>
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
import { metric } from '@/utility/community-comparison.js';
import type { Period } from '@/utility/community-comparison.js';
import { i18n } from '@/i18n.js';

const labels = i18n.ts._communityPulse;
const week = shallowRef<Period>();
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
		week.value = rows[2];
		failed.value = !week.value;
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

onMounted(load);
</script>

<style lang="scss" module>
.summary {
	header, footer {
		display: flex;
		align-items: center;
		gap: 6px 12px;
		flex-wrap: wrap;
	}

	header strong { font-size: 1.08rem; }
	header button {
		margin-inline-start: auto;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		color: var(--MI_THEME-accent);
		&:hover { background: var(--MI_THEME-accentedBg); }
	}

	footer { justify-content: space-between; font-size: .94rem; }
	small { color: var(--home-muted, var(--MI_THEME-fg)); font-size: .88rem; }
}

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
