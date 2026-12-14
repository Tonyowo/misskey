<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="actions">
	<div class="_spacer _gaps" style="--MI_SPACER-w: 700px;">
		<MkInfo>{{ labels.reportHint }}</MkInfo>
		<MkPagination :paginator="reports">
			<template #empty><MkResult type="empty" :text="labels.noReports"/></template>
			<template #default="{ items }">
				<div class="_gaps">
					<section v-for="report in items" :key="report.id" class="_panel _gaps_s" :class="$style.card">
						<header>
							<strong><i class="ti ti-shield" aria-hidden="true"></i> {{ labels.reports }} · {{ report.id }}</strong>
							<b :class="{ [$style.closed]: report.resolved }">{{ labels[reportStatus(report)] }}</b>
						</header>
						<div>{{ labels.submitted }} <MkTime :time="report.createdAt" mode="detail"/></div>
						<div v-if="report.resolvedAt">{{ labels.resolved }} <MkTime :time="report.resolvedAt" mode="detail"/></div>
						<div v-if="report.reviewedAt">{{ labels.reviewed }} <MkTime :time="report.reviewedAt" mode="detail"/></div>
						<details>
							<summary>{{ labels.reportText }}</summary>
							<p class="_selectable">{{ report.comment }}</p>
						</details>
					</section>
				</div>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { markRaw } from 'vue';
import MkInfo from '@/components/MkInfo.vue';
import MkPagination from '@/components/MkPagination.vue';
import { Paginator } from '@/utility/paginator.js';
import { reportStatus } from '@/utility/community-growth.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';

const labels = i18n.ts._communityGrowth;
const reports = markRaw(new Paginator('i/abuse-reports', { limit: 10 }));
const actions = [{ icon: 'ti ti-refresh', text: i18n.ts.reload, handler: () => reports.reload() }];

definePage(() => ({ title: labels.reports, icon: 'ti ti-shield-check' }));
</script>

<style lang="scss" module>
.card {
	padding: 16px;
	overflow-wrap: anywhere;

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	b {
		font-size: .9em;
		padding: 6px 10px;
		border-radius: 18px;
		background: var(--MI_THEME-buttonBg);
	}

	.closed {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}

	div, details {
		font-size: .93em;
	}

	summary {
		cursor: pointer;
		padding-block: 9px;
		border-top: 1px solid var(--MI_THEME-divider);
		color: var(--MI_THEME-accent);
	}

	p {
		margin: 0;
		white-space: pre-wrap;
	}
}
</style>
