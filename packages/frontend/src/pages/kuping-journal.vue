<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow ref="dialog" :width="480" :height="620" @click="cancel" @close="cancel" @esc="cancel" @closed="emit('closed')">
	<template #header>{{ kp.journal }}</template>
	<div class="_gaps_s" :class="$style.content">
		<MkError v-if="failed" @retry="load"/>
		<MkLoading v-else-if="loading"/>
		<p v-else-if="!item || !draft">{{ kp.journalEmpty }}</p>
		<template v-else>
			<div :class="$style.title">
				<XCover :work="item.work" :class="$style.cover"/>
				<div>
					<strong>{{ item.work.title }}</strong>
					<small>{{ catalogueName(item.work.category, item.work.categoryName, item.work.parent) }} <b v-if="item.score"> · ★ {{ item.score.toFixed(1) }}</b></small>
					<small v-if="progress && item.work.episodes">{{ i18n.tsx._kuping.progress({ n: progress.watched }) }} / {{ item.work.episodes }}</small>
				</div>
			</div>
			<div role="group" :aria-label="kp.journalState" :class="$style.states">
				<button v-for="state in shelfStates" :key="state" class="_button" :disabled="busy" :aria-pressed="draft.status === state" @click="changeJournalStatus(draft, state, today)">{{ labels[state] }}</button>
			</div>
			<small v-if="draft.status === 'paused' || draft.status === 'dropped'">{{ kp.journalPauseHint }}</small>
			<div :class="$style.dates">
				<label>{{ kp.journalStart }}<input v-model="draft.startedOn" type="date" :max="today" :disabled="busy"/></label>
				<label>{{ kp.journalFinish }}<input v-model="draft.finishedOn" type="date" :max="today" :disabled="busy"/></label>
			</div>
			<small v-if="!valid" role="alert" :class="$style.error">{{ kp.journalInvalid }}</small>
			<label>{{ kp.journalMemo }}
				<textarea v-model="draft.memo" :disabled="busy" rows="3" maxlength="1000"></textarea>
			</label>
			<small><i class="ti ti-lock" aria-hidden="true"></i> {{ kp.journalHint }}</small>
			<template v-if="item.review">
				<label><input v-model="draft.showcase" type="checkbox" :disabled="busy"/> {{ kp.showcase }}</label>
				<small>{{ kp.journalProfileHint }}</small>
			</template>
			<details @toggle="toggleHistory">
				<summary>{{ kp.scoreHistory }}</summary>
				<small>{{ kp.historyHint }}</small>
				<MkError v-if="historyFailed" @retry="loadHistory"/>
				<MkLoading v-else-if="!history"/>
				<small v-else-if="!history.length">{{ kp.emptyScores }}</small>
				<div v-for="event in history" :key="event.createdAt" :class="$style.event">
					<span v-if="event.baseline">{{ kp.scoreBaseline }}</span>
					<MkTime v-else :time="event.createdAt" mode="absolute"/>
					<b>{{ event.score ? '★ ' + event.score.toFixed(1) : kp.withdrawnScore }}</b>
				</div>
			</details>
			<p v-if="stale" role="alert">{{ kp.ratingStale }} <button class="_textButton" @click="reload">{{ i18n.ts.reload }}</button></p>
			<div class="_buttons" :class="$style.footer">
				<MkButton rounded :disabled="busy" @click="cancel">{{ i18n.ts.cancel }}</MkButton>
				<MkButton rounded primary :disabled="busy || stale || !valid || !dirty" @click="save">{{ i18n.ts.save }}</MkButton>
			</div>
		</template>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, shallowRef, useTemplateRef } from 'vue';
import type { entities } from 'misskey-js';
import { catalogueName } from '@/utility/interest-directory.js';
import { i18n } from '@/i18n.js';
import { rememberWorkStatus } from '@/composables/use-work-interest.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { watchlist, refreshProgress } from '@/composables/use-watchlist.js';
import { journalLabels, journalDate, journalDraft, shelfStates, changeJournalStatus, journalDatesValid } from '@/utility/work-journal.js';
import type { JournalEntry } from '@/utility/work-journal.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import XCover from './kuping-cover.vue';

const props = defineProps<{ workId: string }>();
const emit = defineEmits<{ closed: []; saved: [] }>();
const dialog = useTemplateRef('dialog');
const kp = i18n.ts._kuping;
const today = journalDate();
const loading = ref(true);
const failed = ref(false);
const stale = ref(false);
const busy = ref(false);
const item = shallowRef<JournalEntry>();
const labels = computed(() => journalLabels(item.value?.work.category ?? '', item.value?.work.parent));
const draft = ref<ReturnType<typeof journalDraft>>();
const progress = computed(() => item.value && watchlist.value?.get(item.value.work.tag));
const history = shallowRef<entities.WorksScoreHistoryResponse>();
const historyFailed = ref(false);
const dirty = computed(() => item.value && JSON.stringify(journalDraft(item.value)) !== JSON.stringify(draft.value));
const valid = computed(() => draft.value && journalDatesValid(draft.value.startedOn, draft.value.finishedOn, today));

async function load() {
	loading.value = true;
	failed.value = false;
	try {
		const data = await misskeyApi('works/library', { workId: props.workId });
		item.value = data.items[0];
		draft.value = item.value ? journalDraft(item.value) : undefined;
		history.value = undefined;
		stale.value = false;
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

async function confirmDiscard() {
	return !dirty.value || !(await os.confirm({ type: 'warning', text: kp.journalDiscard })).canceled;
}

async function cancel() {
	if (!busy.value && await confirmDiscard()) dialog.value?.close();
}

async function reload() {
	if (await confirmDiscard()) await load();
}

async function save() {
	const edit = draft.value;
	if (!item.value || !edit || busy.value || !valid.value) return;
	busy.value = true;
	try {
		if (edit.status === 'none' && !item.value.score && !item.value.review && !edit.memo.trim() &&
			(await os.confirm({ type: 'warning', text: kp.journalDelete })).canceled) return;
		await misskeyApi('works/update-library', { items: [edit] });
		rememberWorkStatus(edit.workId, edit.status);
		emit('saved');
		dialog.value?.close();
		os.success();
	} catch (err) {
		if (err && typeof err === 'object' && 'code' in err && err.code === 'LIBRARY_CHANGED') stale.value = true;
		else os.alert({ type: 'error', text: i18n.ts.tryAgain });
	} finally {
		busy.value = false;
	}
}

async function loadHistory() {
	historyFailed.value = false;
	try {
		history.value = await misskeyApi('works/score-history', { workId: props.workId });
	} catch {
		historyFailed.value = true;
	}
}

function toggleHistory(event: Event) {
	if ((event.target as HTMLDetailsElement).open && !history.value) void loadHistory();
}

onMounted(() => {
	void load();
	void refreshProgress();
});
</script>

<style lang="scss" module>
.content {
	padding: 14px 20px 0;
	font-size: 14px;
	small { display: block; line-height: 1.6; font-size: 13px; opacity: .85; }
	input, textarea { accent-color: var(--MI_THEME-accent); }
	input[type=date], textarea {
		display: block;
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
		margin-top: 6px;
		padding: 9px;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 10px;
		background: var(--MI_THEME-bg);
		color: inherit;
		font: inherit;
	}
	textarea { resize: vertical; line-height: 1.55; }
	summary { cursor: pointer; padding-block: 10px; color: var(--MI_THEME-link); }
}
.title, .states, .event { display: flex; align-items: center; gap: 10px; }
.title { overflow-wrap: anywhere; strong { font-size: 17px; } }
.cover { flex: none; width: 50px; }
.states {
	flex-wrap: wrap;
	gap: 4px;
	button { flex: 1 0 auto; padding: 0 5px; min-height: 40px; background: var(--MI_THEME-bg); border-radius: 20px; }
	[aria-pressed=true] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); font-weight: 600; }
}
.dates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.error { color: var(--MI_THEME-error); }
.event { justify-content: space-between; min-height: 36px; }
.footer { position: sticky; bottom: 0; padding-block: 12px; background: var(--MI_THEME-panel); justify-content: flex-end; }
</style>
