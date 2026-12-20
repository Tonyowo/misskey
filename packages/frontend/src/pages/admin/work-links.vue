<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" :class="$style.page">
		<MkInfo>{{ state === 'voiceQueue' ? kp.voiceQueueHelp : kp.linkHelp }}</MkInfo>
		<div :class="$style.tabs" role="group" :aria-label="kp.links">
			<button v-for="key in states" :key="key" class="_button" :disabled="busy || !!editing" :aria-pressed="state === key" @click="state = key">{{ kp[key] }}</button>
		</div>
		<form :class="$style.search" @submit.prevent="load()">
			<MkInput v-model="query" :disabled="busy || !!editing" :maxLength="120"><template #label>{{ kp.search }}</template></MkInput>
			<MkButton rounded :disabled="busy || !!editing" @click="load()">{{ i18n.ts.search }}</MkButton>
		</form>
		<MkError v-if="failed" @retry="load()"/>
		<MkLoading v-else-if="loading"/>
		<template v-else-if="state === 'voiceQueue'">
			<div :class="$style.tabs" role="group" :aria-label="kp.voiceQueue">
				<button v-for="kind in kinds" :key="kind" class="_button" :aria-pressed="issueFilter === kind" :disabled="busy || !!editing" @click="issueFilter = kind">
					{{ issueNames[kind] }} ({{ counts[kind] }})
				</button>
			</div>
			<p v-if="!pendingRows.length" role="status">{{ kp.voiceQueueEmpty }}</p>
			<article v-for="{ row, issues } in pendingRows" :key="row.work.id" class="_panel _gaps" :class="$style.card">
				<div :class="$style.item">
					<XCover :work="row.work"/>
					<div>
						<strong>{{ row.work.title }}</strong>
						<a :href="row.work.sourceUrl + '/characters'" class="_link" target="_blank" rel="noopener noreferrer">{{ kp.voiceSourceLink }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
					</div>
				</div>
				<div v-for="issue in issues" :key="issue.key" class="_gaps_s">
					<button class="_button" :class="$style.issue" :disabled="busy || !!editing" @click="editing = issue.key">
						<span>{{ issue.role }} · {{ issue.actor }}</span>
						<small>{{ [issueNames[issue.kind], ...issue.labels].join(' · ') }} <i class="ti ti-chevron-right" aria-hidden="true"></i></small>
					</button>
					<XVoiceReview v-if="editing === issue.key" :row="row" :initialPair="issue.key" @cancel="editing = ''" @saved="refreshQueue(row)"/>
				</div>
			</article>
		</template>
		<p v-else-if="!rows.length" role="status">{{ kp.reviewEmpty }}</p>
		<template v-else>
			<article v-for="row in rows" :key="row.work.id" class="_panel _gaps" :class="$style.card">
				<strong v-if="row.target"><i class="ti ti-link" aria-hidden="true"></i> {{ row.explicit ? kp.sameId : row.state === 'pending' ? kp.sameTag : kp.manualMatch }}</strong>
				<div :class="$style.pair">
					<div v-for="work in row.target ? [row.work, row.target] : [row.work]" :key="work.id" :class="$style.item">
						<XCover :work="work"/>
						<div>
							<small v-if="row.target">{{ work.id === row.work.id ? kp.incoming : kp.primary }}</small>
							<strong>{{ work.title }}</strong>
							<small>{{ [work.categoryName, work.year || '', work.total ? i18n.tsx._kuping.episodes({ n: work.total }) : '', work.mediaInfo, work.aliases].filter(Boolean).join(' · ') }}</small>
							<a v-if="work.sourceUrl" :href="work.sourceUrl" class="_link" target="_blank" rel="noopener noreferrer">{{ work.sourceUrl.startsWith('https://bgm.tv/') ? 'Bangumi' : 'NeoDB' }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
							<MkA v-else :to="'/works/' + work.id" class="_link">{{ i18n.ts._communityWorks.work }}</MkA>
						</div>
					</div>
				</div>
				<XVoiceReview v-if="editing === 'voice-' + row.work.id" :row="row" @cancel="editing = ''" @saved="refresh"/>
				<XEdit v-else-if="editing === row.work.id" :row="row" @cancel="editing = ''" @saved="refresh"/>
				<div v-else class="_buttons">
					<MkButton rounded :disabled="busy || !!editing" @click="editing = row.work.id"><i class="ti ti-edit" aria-hidden="true"></i> {{ kp.editWork }}</MkButton>
					<MkButton v-if="!row.hidden && row.work.category === 'anime' && row.work.sourceUrl?.startsWith('https://bgm.tv/subject/')" rounded :disabled="busy || !!editing" @click="editing = 'voice-' + row.work.id">{{ kp.voiceReview }}</MkButton>
					<MkButton rounded :disabled="busy || !!editing" @click="visibility(row)">{{ row.hidden ? kp.restoreWork : kp.withdraw }}</MkButton>
				</div>
				<div v-if="row.target && !row.hidden && !editing" class="_buttons">
					<MkButton v-if="state !== 'linked'" primary rounded :disabled="busy || !!editing || row.target.category !== row.work.category" @click="review(row, row.target, 'linked')">{{ kp.link }}</MkButton>
					<MkButton v-if="state !== 'separate'" rounded :disabled="busy || !!editing" @click="review(row, row.target, 'separate')">{{ state === 'linked' ? kp.undoLink : kp.split }}</MkButton>
				</div>
				<template v-if="!editing && !row.hidden && (!row.target || state === 'separate')">
					<div class="_buttons">
						<MkA :to="'/works/' + row.work.id" class="_link">{{ i18n.ts._communityWorks.work }}</MkA>
						<MkButton rounded :disabled="busy || !!editing" @click="choose(row)">{{ active === row.work.id ? i18n.ts.cancel : kp.chooseTarget }}</MkButton>
					</div>
					<template v-if="active === row.work.id">
						<form :class="$style.search" @submit.prevent="find(row)">
							<MkInput v-model="term" :maxLength="120" :disabled="busy || !!editing"><template #label>{{ kp.primary }}</template></MkInput>
							<MkButton rounded :disabled="busy || !!editing || !term.trim()" @click="find(row)">{{ i18n.ts.search }}</MkButton>
						</form>
						<p v-if="results && !results.length">{{ kp.noMatch }}</p>
						<div v-for="work in results" :key="work.id" class="_buttons">
							<MkA class="_link" :to="'/works/' + work.id">{{ [work.title, work.year || '', work.categoryName, work.mediaInfo].filter(Boolean).join(' · ') }}</MkA>
							<MkButton small rounded :disabled="busy || !!editing" @click="review(row, work, 'linked')">{{ kp.link }}</MkButton>
						</div>
					</template>
				</template>
			</article>
		</template>
		<MkButton v-if="more" full rounded :disabled="busy || !!editing" @click="load(true)">{{ state === 'voiceQueue' ? kp.voiceQueueMore : i18n.ts.more }}</MkButton>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import XVoiceReview from './work-voice-review.vue';
import XEdit from './work-edit.vue';
import XCover from '../kuping-cover.vue';

type Row = entities.AdminWorkLinksResponse[number];
const kp = i18n.ts._kuping;
const states = ['pending', 'linked', 'separate', 'single', 'offline', 'voiceQueue'] as const;
const editing = ref('');
const state = ref<typeof states[number]>('pending');
const query = ref('');
const active = ref('');
const term = ref('');
const results = shallowRef<entities.WorksSearchResponse>();
const rows = shallowRef<Row[]>([]);
const busy = ref(false);
const failed = ref(false);
const loading = ref(false);
const more = ref(false);
const kinds = ['all', 'conflict', 'missing', 'ambiguous'] as const;
const issueNames = { all: i18n.ts.all, conflict: kp.voiceConflict, missing: kp.voiceEvidenceSourceNeeded, ambiguous: kp.voiceAmbiguous };
const issueFilter = ref<typeof kinds[number]>('all');
const counts = computed(() => {
	const totals = { all: 0, conflict: 0, missing: 0, ambiguous: 0 };
	for (const row of rows.value) {
		for (const issue of row.voiceIssues ?? []) {
			totals.all++;
			totals[issue.kind]++;
		}
	}
	return totals;
});
const pendingRows = computed(() => rows.value.map(row => ({
	row, issues: (row.voiceIssues ?? []).filter(issue => issueFilter.value === 'all' || issue.kind === issueFilter.value),
})).filter(group => group.issues.length));
let filter = '';

async function refreshQueue(row: Row) {
	busy.value = true;
	editing.value = '';
	try {
		const [updated] = await misskeyApi('admin/work-links', { state: 'voiceQueue', voiceWorkId: row.work.id });
		rows.value = rows.value.map(item => item === row ? updated ?? { ...row, voiceIssues: [] } : item);
	} catch {
		failed.value = true;
	} finally {
		busy.value = false;
	}
}

async function load(append = false) {
	if (busy.value || editing.value) return;
	busy.value = true;
	failed.value = false;
	more.value = false;
	if (!append) {
		active.value = '';
		rows.value = [];
		filter = query.value.trim();
		loading.value = true;
	}
	try {
		const data = await misskeyApi('admin/work-links', { state: state.value === 'offline' ? 'single' : state.value, hidden: state.value === 'offline', query: filter, limit: 21, offset: rows.value.length });
		rows.value = [...rows.value, ...data.slice(0, 20)];
		more.value = data.length > 20;
	} catch {
		failed.value = true;
	} finally {
		loading.value = busy.value = false;
	}
}

function refresh() {
	editing.value = '';
	void load();
}

async function visibility(row: Row) {
	if (busy.value || editing.value) return;
	busy.value = true;
	try {
		const title = label(row.work);
		const { canceled } = await os.confirm({
			type: 'warning', plainText: true, danger: !row.hidden, okText: row.hidden ? kp.restoreWork : kp.withdraw,
			text: row.hidden ? i18n.tsx._kuping.restoreConfirm({ title }) : i18n.tsx._kuping.withdrawConfirm({ title }),
		});
		if (canceled) return;
		await misskeyApi('admin/update-work', { workId: row.work.id, revision: row.revision, hidden: !row.hidden });
		os.success();
	} catch (error) {
		const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
		await os.alert({ type: 'error', text: code === 'WORK_RESTRICTED' ? kp.restricted : code === 'WORK_SOURCE_UNAVAILABLE' ? kp.sourceCheckFailed : code === 'WORK_CHANGED' ? kp.stale : i18n.ts.tryAgain });
	} finally {
		busy.value = false;
	}
	await load();
}

function choose(row: Row) {
	active.value = active.value === row.work.id ? '' : row.work.id;
	results.value = undefined;
	term.value = row.work.title.replace(/(?:第一季|第1季|season 1)$/i, '').trim();
}

watch(term, () => results.value = undefined);

function label(work: Row['work']) {
	return [work.title, work.year || '', work.sourceUrl ? (work.sourceUrl.startsWith('https://bgm.tv/') ? 'Bangumi' : 'NeoDB') : ''].filter(Boolean).join(' · ');
}

async function find(row: Row) {
	if (busy.value || !term.value.trim()) return;
	busy.value = true;
	try {
		results.value = undefined;
		const data = await misskeyApi('works/search', { query: term.value.trim(), category: row.work.category });
		results.value = data.filter(work => work.id !== row.work.id && work.category === row.work.category);
	} catch {
		await os.alert({ type: 'error', text: i18n.ts.tryAgain });
	} finally {
		busy.value = false;
	}
}

async function review(row: Row, target: Row['work'], action: 'linked' | 'separate') {
	if (busy.value || editing.value) return;
	busy.value = true;
	try {
		const { canceled } = await os.confirm({
			type: 'warning', plainText: true, okText: action === 'linked' ? kp.link : kp.split,
			text: action === 'linked' ? i18n.tsx._kuping.linkConfirm({ from: label(row.work), to: label(target) }) : i18n.tsx._kuping.splitConfirm({ title: row.work.title }),
		});
		if (canceled) return;
		await misskeyApi('admin/review-work-link', { workId: row.work.id, targetId: target.id, previousId: row.target?.id, expected: row.state, action });
		os.success();
	} catch {
		await os.alert({ type: 'error', text: kp.conflict });
	} finally {
		busy.value = false;
	}
	await load();
}

watch(state, () => load(), { immediate: true });
definePage(() => ({ title: kp.links, icon: 'ti ti-file-settings' }));
</script>

<style lang="scss" module>
.page { --MI_SPACER-w: 920px; --MI_SPACER-min: 12px; }
.card {
	padding: clamp(14px, 3vw, 22px);
	overflow-wrap: anywhere;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
}
.issue {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	align-items: center;
	gap: 6px;
	padding: 12px;
	border-radius: 8px;
	background: var(--MI_THEME-buttonBg);
	text-align: start;

	small { color: var(--MI_THEME-accent); }
}
.tabs {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
	> button {
		flex: 1 0 98px;
		min-height: 44px;
		border-radius: 20px;
		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: 700;
		}
	}
}
.search { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 12px; }
.pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 14px; }
.item {
	display: grid;
	grid-template-columns: 72px minmax(0, 1fr);
	gap: 14px;
	align-items: center;
	line-height: 1.65;
	small, strong { display: block; }
}
</style>
