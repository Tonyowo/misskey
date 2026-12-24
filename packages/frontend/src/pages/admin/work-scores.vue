<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" :class="$style.page">
		<details :class="$style.help">
			<summary>{{ i18n.ts.help }}</summary>
			<MkInfo>{{ kp.auditHelp }}</MkInfo>
		</details>
		<div class="_panel" :class="$style.tabs" role="group" :aria-label="kp.scoreAudit">
			<button v-for="tab in tabs" :key="tab.state" class="_button" :disabled="locked" :aria-pressed="state === tab.state" @click="switchTab(tab.state)">{{ tab.title }}</button>
		</div>
		<form :class="$style.search" @submit.prevent="search">
			<MkInput v-model="query" type="search" :maxLength="120" :disabled="locked"><template #label>{{ kp.auditSearch }}</template></MkInput>
			<MkButton rounded type="submit" :disabled="locked">{{ i18n.ts.search }}</MkButton>
		</form>
		<MkLoading v-if="loading && !rows.length"/>
		<p v-else-if="!rows.length && !failed" role="status">{{ i18n.ts.nothing }}</p>
		<article v-for="row in rows" :key="row.eventId" class="_panel _gaps_s" :class="$style.card">
			<header>
				<MkA :to="'/works/' + row.workId" class="_link">{{ row.title }}</MkA>
				<b>★ {{ row.score.toFixed(1) }}</b>
				<span>{{ row.baseline ? kp.scoreBaseline : row.current ? kp.auditCurrent : kp.auditPast }}</span>
			</header>
			<div :class="$style.meta">
				<MkA :to="'/@' + row.username">@{{ row.username }}</MkA>
				<MkTime :time="row.createdAt" mode="absolute"/>
				<strong v-if="row.decision">{{ row.excluded ? kp.auditExcluded : kp.auditAllowed }}</strong>
			</div>
			<div v-if="row.voters || row.works" :class="$style.signals">
				<span v-if="row.voters">{{ kp.auditBurst }} · {{ row.voters }}</span>
				<span v-if="row.works">{{ kp.auditBatch }} · {{ row.works }}</span>
			</div>
			<details v-if="row.history.length">
				<summary class="_link">{{ kp.auditHistory }}</summary>
				<div v-for="(item, index) in row.history" :key="index" :class="$style.log">
					<small>{{ item.excluded ? kp.auditExcluded : kp.auditAllowed }} · @{{ item.admin }} · <MkTime mode="absolute" :time="item.createdAt"/></small>
					<div>{{ item.reason }}</div>
				</div>
			</details>
			<small v-if="row.username === $i?.username">{{ kp.auditSelf }}</small>
			<form v-else-if="editing === row.eventId" class="_gaps_s" @submit.prevent="save(row)">
				<small>{{ kp.auditScope }}</small>
				<MkInput v-model="reason" :maxLength="300" :disabled="saving"><template #label>{{ kp.auditReason }}</template></MkInput>
				<div class="_buttons">
					<MkButton rounded :disabled="saving" @click="editing = null">{{ i18n.ts.cancel }}</MkButton>
					<MkButton rounded primary :danger="exclude" type="submit" :disabled="saving || !reason.trim()">{{ exclude ? kp.auditRemove : row.excluded ? kp.auditRestore : kp.auditKeep }}</MkButton>
				</div>
			</form>
			<div v-else class="_buttons">
				<MkButton v-if="!row.decision || row.excluded" rounded :disabled="locked" @click="edit(row, false)">{{ row.excluded ? kp.auditRestore : kp.auditKeep }}</MkButton>
				<MkButton v-if="!row.excluded" rounded danger :disabled="locked" @click="edit(row, true)">{{ kp.auditRemove }}</MkButton>
			</div>
		</article>
		<MkError v-if="failed && !locked" @retry="load(retryOffset)"/>
		<MkButton v-else-if="more" rounded :disabled="locked" @click="load(rows.length)">{{ i18n.ts.showMore }}</MkButton>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';

type Row = entities.AdminWorkScoresResponse[number];
const kp = i18n.ts._kuping;
const tabs = [
	{ state: 'pending', title: kp.auditQueue },
	{ state: 'accepted', title: kp.auditAllowed },
	{ state: 'excluded', title: kp.auditExcluded },
	{ state: 'all', title: kp.auditAll },
] as const;
type State = typeof tabs[number]['state'];
const state = ref<State>('pending');
const rows = shallowRef<Row[]>([]);
const query = ref('');
let filter = '';
const more = ref(false);
const failed = ref(false);
let retryOffset = 0;
const loading = ref(false);
const saving = ref(false);
const editing = ref<string | null>(null);
const reason = ref('');
const exclude = ref(false);
const locked = computed(() => loading.value || saving.value || editing.value != null);

async function load(offset = 0) {
	if (loading.value || editing.value) return;
	loading.value = true;
	failed.value = false;
	try {
		const next = await misskeyApi('admin/work-scores', { query: filter, state: state.value, offset });
		const prefix = rows.value.slice(0, offset);
		const page = next.slice(0, 20);
		// Preserve subsequent loaded cards when reviewing an earlier page.
		const tail = next.length > 20 ? rows.value.slice(offset + 20) : [];
		if (!tail.length) more.value = next.length > 20;
		const seen = new Set<string>();
		rows.value = [...prefix, ...page, ...tail].filter(item => {
			if (seen.has(item.eventId)) return false;
			seen.add(item.eventId);
			return true;
		});
	} catch {
		retryOffset = offset;
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

function search() {
	if (locked.value) return;
	filter = query.value.trim();
	rows.value = [];
	more.value = false;
	void load();
}

function switchTab(tab: State) {
	state.value = tab;
	search();
}

function edit(row: Row, remove: boolean) {
	editing.value = row.eventId;
	exclude.value = remove;
	reason.value = '';
}

async function save(row: Row) {
	if (saving.value || !reason.value.trim()) return;
	const offset = Math.floor(rows.value.indexOf(row) / 20) * 20;
	saving.value = true;
	try {
		await misskeyApi('admin/review-work-score', { eventId: row.eventId, expected: row.decision, excluded: exclude.value, reason: reason.value.trim() });
		editing.value = null;
		os.success();
		await load(offset);
	} catch (err) {
		if (err && typeof err === 'object' && 'code' in err && err.code === 'SCORE_DECISION_CONFLICT') {
			editing.value = null;
			await load(offset);
			os.alert({ type: 'warning', text: kp.ratingStale });
		} else {
			os.alert({ type: 'error', text: i18n.ts.error });
		}
	} finally {
		saving.value = false;
	}
}

void load();
definePage(() => ({ title: kp.scoreAudit, icon: 'ti ti-star' }));
</script>

<style lang="scss" module>
.page { --MI_SPACER-w: 820px; }
.tabs, .meta, .signals, .card header {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px 12px;
}
.help summary { cursor: pointer; color: var(--MI_THEME-fgTransparentWeak); line-height: 2; }
.tabs {
	padding: 6px;
	gap: 4px;
	button {
		flex: 1;
		white-space: nowrap;
		border-radius: 20px;
		padding: 10px 4px;
		font-size: 14px;
		min-height: 40px;
		&[aria-pressed=true] { color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); font-weight: 600; }
	}
}
.search {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: end;
	gap: 10px;
}
.card {
	padding: clamp(14px, 3vw, 22px);
	border: 1px solid var(--MI_THEME-divider);
	overflow-wrap: anywhere;
	header { font-weight: 600; }
	header span { font-size: 13px; font-weight: 400; margin-left: auto; }
	b { color: color-mix(in srgb, var(--MI_THEME-fg) 42%, #f59e0b); }
	summary, small { font-size: 14px; }
}
.meta { font-size: 14px; color: var(--MI_THEME-fg); }
.signals span, .log {
	background: var(--MI_THEME-accentedBg);
	padding: 6px 10px;
	border-radius: 10px;
	font-size: 14px;
}
.log { margin-top: 8px; line-height: 1.6; }
</style>
