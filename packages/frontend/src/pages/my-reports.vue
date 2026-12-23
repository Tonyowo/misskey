<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="frame.bar" :title="labels.reports" fallback="/my">
			<button class="_button" :aria-label="i18n.ts.reload" :disabled="reports.fetching.value" @click="refresh()"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="frame.body">
		<div :class="$style.info"><i class="ti ti-shield-check" aria-hidden="true"></i> {{ labels.reportHint }}</div>
		<MkA v-if="reportId" class="_link" to="/my/reports">{{ i18n.ts._discipline.all }}</MkA>
		<MkPagination :key="reportId" :paginator="reports">
			<template #empty><MkResult type="empty" emptyIcon="ti-shield-check" :text="labels.noReports"/></template>
			<template #default="{ items }">
				<div>
					<details v-for="report in items" :key="report.id" :open="report.id === reportId" :class="$style.record">
						<summary :class="frame.row">
							<span :class="$style.icon"><i class="ti" :class="report.resolved ? 'ti-shield-check' : 'ti-shield'" aria-hidden="true"></i></span>
							<span :class="$style.copy">
								<strong class="_nowrap">{{ reportTitle(report.comment) || labels.reportText }}</strong>
								<small><MkTime :time="report.reviewedAt ?? report.resolvedAt ?? report.createdAt"/> · {{ report.reviewedAt ? labels.reviewed : report.resolvedAt ? labels.resolved : labels.submitted }}</small>
							</span>
							<b>{{ labels[reportStatus(report)] }}</b>
							<i class="ti ti-chevron-right" aria-hidden="true"></i>
						</summary>
						<div :class="$style.details" class="_selectable">
							<strong>{{ labels.reportText }}</strong>
							<p>{{ report.comment }}</p>
							<div>{{ i18n.ts._communitySafety.reportId }} · {{ report.id }}</div>
							<div>{{ labels.submitted }} <MkTime :time="report.createdAt" mode="detail"/></div>
							<div v-if="report.resolvedAt">{{ labels.resolved }} <MkTime :time="report.resolvedAt" mode="detail"/></div>
							<div v-if="report.reviewedAt">{{ labels.reviewed }} <MkTime :time="report.reviewedAt" mode="detail"/></div>
							<div v-if="report.resolved" class="_gaps_s" :class="$style.feedback">
								<strong>{{ pulse.question }}</strong>
								<small>{{ pulse.hint }}</small>
								<div class="_buttons">
									<MkButton v-for="value in [true, false]" :key="String(value)" rounded small :disabled="busy != null" :primary="selection(report) === value" :aria-pressed="selection(report) === value" @click="rate(report, value)">
										<i :class="value ? 'ti ti-check' : 'ti ti-message-circle'"></i> {{ value ? pulse.yes : pulse.no }}
									</MkButton>
								</div>
								<div v-if="selection(report) != null" role="status">
									{{ pulse.thanks }}
									<button class="_textButton" :disabled="busy != null" @click="rate(report, null)">{{ pulse.undo }}</button>
								</div>
								<small v-if="failed === report.id" role="alert">{{ pulse.saveError }}</small>
							</div>
						</div>
					</details>
				</div>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, markRaw, onActivated, onDeactivated } from 'vue';
import type { entities } from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import frame from './library/library.module.scss';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import MkPagination from '@/components/MkPagination.vue';
import { Paginator } from '@/utility/paginator.js';
import { useGlobalEvent } from '@/events.js';
import { reportTitle } from '@/utility/report-form.js';
import { reportStatus } from '@/utility/community-growth.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';

type Report = entities.IAbuseReportsResponse[number];
const pulse = i18n.ts._communityPulse;
const busy = ref<string | null>(null);
const failed = ref('');
const votes = ref(new Map<string, boolean | null>());

function selection(report: Report) {
	const key = report.id + ':' + report.reviewedAt;
	return votes.value.has(key) ? votes.value.get(key) : report.helpful;
}

async function rate(report: Report, helpful: boolean | null) {
	if (busy.value || selection(report) === helpful) return;
	busy.value = report.id;
	failed.value = '';
	try {
		await misskeyApi('i/report-feedback', { reportId: report.id, reviewedAt: report.reviewedAt, helpful }, undefined, AbortSignal.timeout?.(15000));
		votes.value.set(report.id + ':' + report.reviewedAt, helpful);
	} catch {
		failed.value = report.id;
	} finally {
		busy.value = null;
	}
}

const labels = i18n.ts._communityGrowth;
const props = defineProps<{ reportId?: string }>();
const reports = computed(() => markRaw(new Paginator('i/abuse-reports', { limit: 10, params: { reportId: props.reportId } })));
let inactive = false;

function refresh() {
	votes.value.clear();
	failed.value = '';
	void reports.value.reload();
}

onDeactivated(() => { inactive = true; });
onActivated(() => {
	if (inactive) refresh();
	inactive = false;
});
useGlobalEvent('abuseReportSubmitted', () => {
	if (!inactive) refresh();
});

definePage(() => ({ title: labels.reports, icon: 'ti ti-shield-check' }));
</script>

<style lang="scss" module>
.feedback {
	margin-top: 14px;
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 14px;
	line-height: 1.6;
	button { min-height: 40px; }
}

.info {
	display: flex;
	align-items: center;
	gap: 12px;
	margin: 6px 0 14px;
	padding: 13px 16px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	border-radius: 14px;
	font-size: .93rem;
	line-height: 1.55;
}

.record {
	summary { cursor: pointer; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	b, .icon {
		font-size: .86rem;
		padding: 5px 9px;
		border-radius: 18px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
	b { max-width: 31%; font-weight: 500; }
	.icon {
		display: grid;
		place-items: center;
		width: 53px;
		height: 53px;
		background: var(--MI_THEME-bg);
		border-radius: 12px;
		padding: 0;
		font-size: 1.5rem;
	}
	summary > i { color: var(--MI_THEME-accent); }
	&[open] summary > i { transform: rotate(90deg); }
}

.copy {
	display: grid;
	min-width: 0;
	flex: 1;
	gap: 6px;

	small { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: .93rem; }
}

.details {
	padding: 15px;
	line-height: 1.7;
	background: var(--MI_THEME-bg);
	font-size: .93rem;

	p { white-space: pre-wrap; }
}
</style>
