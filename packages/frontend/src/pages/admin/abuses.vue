<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions">
	<div v-if="iAmModerator" class="_spacer _gaps" style="--MI_SPACER-w: 860px;">
		<section class="_panel _gaps" :class="$style.overview" :aria-label="labels.panel">
			<div :class="$style.heading">
				<h2>{{ labels.panel }}</h2>
				<MkA class="_link" to="/admin/appeals">{{ i18n.ts._discipline.pending }}</MkA>
				<MkA v-if="iAmAdmin" to="/admin/abuse-report-notification-recipient" class="_link">{{ i18n.ts.notificationSetting }}</MkA>
			</div>
			<div :class="$style.tasks">
				<button
					v-for="item in tasks" :key="item.key" type="button" class="_button"
					:aria-pressed="state === item.key" @click="selectQueue(item.key)"
				>
					<i :class="item.icon" aria-hidden="true"></i>
					<b>{{ item.count ?? '—' }}</b>
					<span>{{ item.title }}</span>
				</button>
				<MkA v-if="canManageRooms" to="/my/messages?tab=groups&focus=approvals">
					<i class="ti ti-users-group" aria-hidden="true"></i>
					<b>{{ requests ?? '—' }}</b>
					<span>{{ labels.approveJoin }}</span>
				</MkA>
			</div>
			<div v-if="failed" class="_buttons" role="alert">
				{{ labels.summaryError }}
				<MkButton small rounded @click="refresh">{{ i18n.ts.retry }}</MkButton>
			</div>
			<details v-if="summary" :class="$style.history">
				<summary>
					<strong>{{ labels.statistics }}</strong>
					<small>{{ i18n.tsx._communityModeration.reviewCount({ total: summary.reviewed, changed: summary.changed }) }}</small>
				</summary>
				<div :class="$style.stats">
					<div><b>{{ summary.resolved }}</b>{{ labels.resolved }}</div>
					<div><b>{{ durationLabel(summary.averageSeconds) }}</b>{{ labels.processingTime }}</div>
					<div><b>{{ changeRate(summary.changed, summary.reviewed) }}</b>{{ labels.changeRate }}</div>
				</div>
				<small :class="$style.hint">{{ labels.statsHint }}</small>
			</details>
		</section>

		<div class="_panel _gaps_s" :class="$style.controls">
			<h2>{{ labels.queue }}</h2>
			<div :class="$style.inputs">
				<MkSelect v-model="state" :items="stateDef">
					<template #label>{{ i18n.ts.state }}</template>
				</MkSelect>
				<MkSelect v-model="targetUserOrigin" :items="targetUserOriginDef">
					<template #label>{{ labels.targetSource }}</template>
				</MkSelect>
				<MkSelect v-model="reporterOrigin" :items="reporterOriginDef">
					<template #label>{{ labels.reporterSource }}</template>
				</MkSelect>
			</div>
			<small :class="$style.hint">{{ labels.rules }}</small>
		</div>

		<MkPagination :paginator="paginator">
			<template #empty><MkResult type="empty" :text="labels.empty"/></template>
			<template #default="{items}">
				<div class="_gaps">
					<XAbuseReport v-for="report in items" :key="report.id" :report="report" @resolved="resolved"/>
				</div>
			</template>
		</MkPagination>
	</div>
	<MkResult v-else type="error" :text="i18n.ts.permissionDeniedError"/>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, markRaw, onActivated, onMounted, onDeactivated } from 'vue';
import type { entities } from 'misskey-js';
import MkSelect from '@/components/MkSelect.vue';
import MkPagination from '@/components/MkPagination.vue';
import XAbuseReport from '@/components/MkAbuseReport.vue';
import { i18n } from '@/i18n.js';
import { $i, iAmAdmin, iAmModerator } from '@/i.js';
import { definePage } from '@/page.js';
import { useMkSelect } from '@/composables/use-mkselect.js';
import MkButton from '@/components/MkButton.vue';
import { Paginator } from '@/utility/paginator.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { durationLabel, changeRate } from '@/utility/abuse-report.js';
import { globalEvents } from '@/events.js';

const labels = i18n.ts._communityModeration;
const summary = ref<entities.AdminAbuseReportSummaryResponse | null>(null);
const requests = ref<number | null>(null);
const failed = ref(false);
const canManageRooms = computed(() => $i?.policies.chatAvailability === 'available');
const tasks = computed(() => [
	{ key: 'unresolved', title: labels.pending, count: summary.value?.unresolved, icon: 'ti ti-inbox' },
	{ key: 'reviewable', title: labels.reviewable, count: summary.value?.reviewable, icon: 'ti ti-checks' },
] as const);

const { model: state, def: stateDef } = useMkSelect({
	items: [
		{ label: labels.pending, value: 'unresolved' },
		{ label: labels.reviewable, value: 'reviewable' },
		{ label: labels.resolved, value: 'resolved' },
		{ label: labels.reviewed, value: 'reviewed' },
		{ label: labels.changed, value: 'changed' },
		{ label: i18n.ts.all, value: 'all' },
	],
	initialValue: 'unresolved',
});
const origins = [
	{ label: i18n.ts.all, value: 'combined' },
	{ label: i18n.ts.local, value: 'local' },
	{ label: i18n.ts.remote, value: 'remote' },
] as const;
const { model: reporterOrigin, def: reporterOriginDef } = useMkSelect({ items: [...origins], initialValue: 'combined' });
const { model: targetUserOrigin, def: targetUserOriginDef } = useMkSelect({ items: [...origins], initialValue: 'combined' });

const paginator = markRaw(new Paginator('admin/abuse-user-reports', {
	limit: 10,
	computedParams: computed(() => ({
		state: state.value,
		reporterOrigin: reporterOrigin.value,
		targetUserOrigin: targetUserOrigin.value,
	})),
}));

let generation = 0;
let active = false;

async function refresh() {
	if (!iAmModerator) return;
	const current = ++generation;
	const [reports, groups] = await Promise.allSettled([
		misskeyApi('admin/abuse-report/summary', {}),
		canManageRooms.value ? misskeyApi('chat/summary', {}) : null,
	]);
	if (current !== generation) return;
	failed.value = reports.status === 'rejected' || groups.status === 'rejected';
	summary.value = reports.status === 'fulfilled' ? reports.value : null;
	requests.value = groups.status === 'fulfilled' ? groups.value?.pendingRequests ?? null : null;
	if (summary.value) globalEvents.emit('abuseReportCount', summary.value.unresolved);
}

function activate() {
	if (active) return;
	active = true;
	void refresh();
}

onMounted(activate);
onActivated(activate);
onDeactivated(() => { active = false; });

function selectQueue(key: 'unresolved' | 'reviewable') {
	state.value = key;
	reporterOrigin.value = 'combined';
	targetUserOrigin.value = 'combined';
}

async function resolved(reportId: string) {
	void refresh();
	if (state.value === 'unresolved' || state.value === 'reviewable') {
		paginator.removeItem(reportId);
		if (paginator.items.value.length === 0) void paginator.reload();
		return;
	}

	// Keep other open forms mounted, including any unsaved reasons.
	const current = paginator.items.value.find(item => item.id === reportId);
	if (!current) return;
	const [updated] = await misskeyApi('admin/abuse-user-reports', { reportId }).catch(() => []);
	if (!paginator.items.value.includes(current)) return;
	if (updated) {
		paginator.updateItem(reportId, () => updated);
	} else {
		paginator.removeItem(reportId);
	}
}

const headerActions = computed(() => iAmModerator ? [{
	icon: 'ti ti-refresh',
	text: i18n.ts.reload,
	handler: () => {
		void paginator.reload();
		void refresh();
	},
}] : []);

definePage(() => ({
	title: i18n.ts.abuseReports,
	icon: 'ti ti-exclamation-circle',
}));
</script>

<style module lang="scss">
.overview, .controls {
	padding: clamp(12px, 3vw, 20px);

	h2 {
		font-size: 1.05em;
		margin: 0;
	}
}

.history {
	summary { cursor: pointer; line-height: 2; }
	small { margin-inline-start: 6px; }
	.stats { margin-block: 10px; }
}

.heading {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 6px;
}

.hint, .heading small {
	color: var(--MI_THEME-fg);
	opacity: .76;
	line-height: 1.55;
}

.tasks, .stats {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(28%, 120px), 1fr));
	gap: 8px;
}

.tasks {
	button, a {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-direction: column;
		padding: 14px 4px;
		border-radius: 14px;
		background: var(--MI_THEME-bg);
		gap: 6px;
		font-size: .9em;
		overflow-wrap: anywhere;
		text-align: center;

		i {
			font-size: 1.3em;
		}

		b {
			font-size: 1.7em;
		}

		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			box-shadow: inset 0 0 0 1px var(--MI_THEME-accent);
		}

		&:hover {
			background: var(--MI_THEME-panelHighlight);
			text-decoration: none;
		}
	}
}

.stats {
	text-align: center;
	font-size: .89em;

	b {
		display: block;
		font-size: 1.3em;
		margin-bottom: 4px;
	}

	> div + div {
		border-left: 1px solid var(--MI_THEME-divider);
	}
}

.inputs {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 10px;
}

@media (max-width: 520px) {
	.inputs {
		grid-template-columns: repeat(2, minmax(0, 1fr));

		> :first-child {
			grid-column: 1 / -1;
		}
	}
}
</style>
