<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.chart" role="group" :aria-label="kp.histogram">
	<div :class="$style.mean">
		<strong>{{ ratings.average.toFixed(1) }}</strong>
		<span aria-hidden="true" :class="$style.stars"><span :style="{ width: ratings.average * 10 + '%' }">★★★★★</span>★★★★★</span>
		<small>{{ i18n.tsx._kuping.voters({ n: ratings.count }) }}</small>
	</div>
	<div>
		<div v-for="n in [5, 4, 3, 2, 1]" :key="n" :class="$style.row">
			<span>{{ n }} ★</span>
			<progress :value="ratings.distribution[n - 1]" :max="ratings.count" :aria-label="n + ' ★'" :title="i18n.tsx._kuping.voters({ n: ratings.distribution[n - 1] })"></progress>
			<span>{{ Math.round(100 * ratings.distribution[n - 1] / ratings.count) }}%</span>
		</div>
	</div>
</div>
</template>

<script setup lang="ts">
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';

defineProps<{ ratings: Pick<entities.WorksRatingsResponse, 'count' | 'average' | 'distribution'> }>();
const kp = i18n.ts._kuping;
</script>

<style module lang="scss">
.chart {
	display: grid;
	grid-template-columns: 34% minmax(0, 1fr);
	align-items: center;
	gap: 12px;
	padding-block: 6px;
	font-variant-numeric: tabular-nums;
}
.mean {
	display: grid;
	justify-items: center;
	gap: 4px;
	strong { font-size: 29px; }
	small { text-align: center; font-size: 12px; }
}
.stars {
	position: relative;
	white-space: nowrap;
	color: var(--MI_THEME-divider);
	span { position: absolute; overflow: hidden; color: var(--MI_THEME-warn); }
}
.row {
	display: grid;
	grid-template-columns: 28px 1fr 38px;
	align-items: center;
	min-height: 20px;
	font-size: 12px;
	span:last-child { text-align: end; }
	progress {
		width: 100%;
		height: 6px;
		border: 0;
		appearance: none;
		background: var(--MI_THEME-divider);
		border-radius: 6px;
		overflow: hidden;
		&::-webkit-progress-bar { background: transparent; }
		&::-webkit-progress-value { background: var(--MI_THEME-warn); }
		&::-moz-progress-bar { background: var(--MI_THEME-warn); }
	}
}
</style>
