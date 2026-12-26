<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<MkLoading v-if="fetching"/>
	<MkError v-else-if="failed" @retry="load"/>
	<div v-else-if="empty" :class="$style.empty" role="status">{{ i18n.ts._communityPanel.noActivity }}</div>
	<div v-else :class="$style.root">
		<canvas ref="chartEl" role="img" :aria-label="summary"></canvas>
	</div>
</div>
</template>

<script lang="ts" setup>
import { nextTick, onMounted, onUnmounted, useTemplateRef, ref } from 'vue';
import { Chart } from 'chart.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { store } from '@/store.js';
import { useChartTooltip } from '@/composables/use-chart-tooltip.js';
import { chartVLine } from '@/utility/chart-vline.js';
import { initChart } from '@/utility/init-chart.js';

initChart();

const chartEl = useTemplateRef('chartEl');
const now = new Date();
let chartInstance: Chart | null = null;
let disposed = false;
const chartLimit = 7;
const fetching = ref(true);
const empty = ref(false);
const failed = ref(false);
const summary = ref('');

const { handler: externalTooltipHandler } = useChartTooltip();

async function renderChart() {
	if (chartInstance) {
		chartInstance.destroy();
	}

	const getDate = (ago: number) => {
		const y = now.getFullYear();
		const m = now.getMonth();
		const d = now.getDate();

		return new Date(y, m, d - ago);
	};

	const format = (arr: number[]) => {
		return arr.map((v, i) => ({
			x: getDate(i).getTime(),
			y: v,
		}));
	};

	const raw = await misskeyApi('charts/active-users', { limit: chartLimit, span: 'day' });

	if (disposed) return;

	const vLineColor = store.s.darkMode ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)';

	const colorRead = '#3498db';
	const colorWrite = '#2ecc71';

	empty.value = !raw.read.some(Boolean) && !raw.write.some(Boolean);
	if (empty.value) return;

	const labels = i18n.ts._communityPanel;
	summary.value = raw.read.map((read, i) =>
		`${getDate(i).toLocaleDateString()} · ${labels.read} ${read} · ${labels.write} ${raw.write[i]}`
	).join(', ');
	fetching.value = false;
	await nextTick();
	if (disposed || chartEl.value == null) return;

	chartInstance = new Chart(chartEl.value, {
		type: 'bar',
		data: {
			datasets: [{
				parsing: false,
				label: i18n.ts._communityPanel.read,
				data: format(raw.read).slice().reverse(),
				pointRadius: 0,
				borderWidth: 0,
				borderJoinStyle: 'round',
				borderRadius: 4,
				backgroundColor: colorRead,
				barPercentage: 0.7,
				categoryPercentage: 0.5,
				fill: true,
			}, {
				parsing: false,
				label: i18n.ts._communityPanel.write,
				data: format(raw.write).slice().reverse(),
				pointRadius: 0,
				borderWidth: 0,
				borderJoinStyle: 'round',
				borderRadius: 4,
				backgroundColor: colorWrite,
				barPercentage: 0.7,
				categoryPercentage: 0.5,
				fill: true,
			}],
		},
		options: {
			maintainAspectRatio: false,
			layout: {
				padding: {
					left: 0,
					right: 8,
					top: 0,
					bottom: 0,
				},
			},
			scales: {
				x: {
					type: 'time',
					offset: true,
					time: {
						unit: 'day',
						displayFormats: {
							day: 'M/d',
							month: 'Y/M',
						},
					},
					grid: {
						display: false,
					},
					ticks: {
						display: true,
						maxRotation: 0,
						autoSkipPadding: 8,
					},
				},
				y: {
					position: 'left',
					beginAtZero: true,
					grid: {
						display: true,
					},
					ticks: {
						precision: 0,
					},
				},
			},
			interaction: {
				intersect: false,
				mode: 'index',
			},
			plugins: {
				legend: {
					display: true,
					align: 'start',
					labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8 },
				},
				tooltip: {
					enabled: false,
					mode: 'index',
					animation: {
						duration: 0,
					},
					external: externalTooltipHandler,
				},
			},
		},
		plugins: [chartVLine(vLineColor)],
	});
}

async function load() {
	fetching.value = true;
	failed.value = false;
	try {
		await renderChart();
	} catch {
		failed.value = true;
	} finally {
		fetching.value = false;
	}
}

onMounted(load);

onUnmounted(() => {
	disposed = true;
	chartInstance?.destroy();
});
</script>

<style lang="scss" module>
.empty {
	padding: 12px;
	border-radius: 12px;
	text-align: center;
	background: var(--MI_THEME-bg);
	color: var(--home-muted, var(--MI_THEME-fg));
	font-size: .94rem;
}

.root {
	position: relative;
	height: clamp(175px, 30cqi, 240px);
}
</style>
