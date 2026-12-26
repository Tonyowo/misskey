<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<XFrame current="library">
	<div ref="rootEl" :class="feed.feed">
		<section v-if="$i" class="_panel" :class="$style.card">
			<div :class="$style.owner">
				<MkAvatar :user="$i" :class="$style.avatar"/>
				<div>
					<strong><MkUserName :user="$i"/></strong>
					<small><i class="ti ti-lock" aria-hidden="true"></i> {{ kp.privateShelf }}</small>
				</div>
				<button v-if="managing || result?.items.length" class="_textButton" :disabled="busy || loading || query.trim() !== search" @click="manage(!managing)">{{ managing ? i18n.ts.cancel : kp.journalBatch }}</button>
			</div>
			<div v-if="result && !emptyShelf" :class="$style.stats">
				<button v-for="key in keys" :key="key" :disabled="managing" class="_button" :aria-pressed="filter === key" @click="filter = filter === key ? 'all' : key">
					<strong>{{ result[key] }}</strong>
					<small>{{ labels[key] }}</small>
				</button>
			</div>
		</section>
		<div v-if="watchFailed" class="_panel" :class="$style.card" role="alert">{{ i18n.ts._community.topicSyncError }} <button class="_textButton" @click="refreshProgress">{{ i18n.ts.retry }}</button></div>
		<section v-if="continuing.length" class="_panel" :class="$style.card">
			<div :class="$style.heading">
				<strong><i class="ti ti-player-play" aria-hidden="true"></i> {{ kp.track }}</strong>
			</div>
			<div :class="$style.continuing">
				<div v-for="{ work, watched, length } in continuing" :key="work.id">
					<MkA :to="'/works/' + work.id">
						<XCover :work="work"/>
						<div>
							<strong class="_nowrap">{{ work.title }}</strong>
							<small>{{ i18n.tsx._kuping.progress({ n: watched }) }} / {{ length }}</small>
							<progress :aria-label="work.title" :max="length" :value="watched"></progress>
						</div>
					</MkA>
					<button v-if="watched < work.episodes" class="_button" :aria-label="work.title + ' · ' + i18n.tsx._kuping.calendarContinue({ n: watched + 1 })" :title="i18n.tsx._kuping.calendarContinue({ n: watched + 1 })" :disabled="progressLoading || savingProgress" @click="advance(work.tag, watched)">+1</button>
					<MkA v-else :to="'/works/' + work.id" :aria-label="work.title + ' · ' + kp.detailTitle" :class="$style.resume"><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				</div>
			</div>
		</section>
		<section v-if="emptyShelf" class="_panel">
			<MkResult type="empty" emptyIcon="ti-books" :text="kp.emptyShelf">
				<MkA class="_link" to="/works">{{ kp.explore }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			</MkResult>
		</section>
		<section v-else class="_panel" :class="$style.card">
			<div :class="[feed.tabs, $style.tabs]">
				<button v-for="key in filters" :key="key" :disabled="managing" class="_button" :aria-pressed="filter === key" @click="filter = key">{{ filterLabels[key] }}</button>
			</div>
			<div v-if="!managing" :class="$style.tools">
				<input v-model="query" type="search" maxlength="120" :aria-label="kp.journalSearch" :placeholder="kp.journalSearch"/>
				<select v-model="category" :aria-label="i18n.ts.category">
					<option value="">{{ kp.journalCategory }}</option>
					<option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
				</select>
				<select v-model="sort" :aria-label="i18n.ts.sort">
					<option v-for="(label, value) in sorts" :key="value" :value="value">{{ label }}</option>
				</select>
			</div>
			<div v-else :class="$style.batch">
				<div :class="$style.line">
					<button class="_textButton" :disabled="busy" @click="selectPage">{{ selected.length ? i18n.ts.reset : kp.journalPickPage }}</button>
					<strong>{{ i18n.tsx._kuping.journalPicked({ n: selected.length }) }}</strong>
					<select v-model="target" :aria-label="kp.journalState" :disabled="busy">
						<option disabled value="">{{ kp.journalBatchStatus }}</option>
						<option v-for="state in shelfStates" :key="state" :value="state">{{ filterLabels[state] }}</option>
					</select>
					<button class="_textButton" :disabled="busy || !selected.length || !target" @click="apply">{{ i18n.ts.apply }}</button>
				</div>
				<small>{{ target === 'paused' || target === 'dropped' ? kp.journalPauseHint : target === 'doing' || target === 'done' ? kp.journalDateHint : kp.journalSelect }}</small>
			</div>
			<div v-if="filter === 'showcase' && $i" :class="$style.line">
				<small>{{ kp.journalProfileHint }}</small>
				<MkA class="_link" :to="'/@' + $i.username">{{ i18n.ts._communityProfile.publicPage }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			</div>
			<MkLoading v-if="loading && !result?.items.length"/>
			<div v-else-if="result?.items.length" :class="$style.grid">
				<article v-for="item in result.items" :key="item.work.id" :data-scroll-anchor="item.work.id">
					<label v-if="managing" :class="$style.pick">
						<input v-model="selected" type="checkbox" :disabled="busy || (selected.length >= 24 && !selected.includes(item.work.id))" :value="item.work.id"/>
						<XCover :work="item.work"/>
						<strong class="_nowrap">{{ item.work.title }}</strong>
					</label>
					<MkA v-else :to="'/works/' + item.work.id">
						<XCover :work="item.work"/>
						<strong class="_nowrap" :title="item.work.title">{{ item.work.title }}</strong>
					</MkA>
					<small class="_nowrap"><i v-if="item.showcase && item.review" class="ti ti-user-check" role="img" :title="kp.journalProfile" :aria-label="kp.journalProfile"></i> {{ catalogueName(item.work.category, item.work.categoryName, item.work.parent) }} <b v-if="item.score">★ {{ item.score.toFixed(1) }}</b></small>
					<small v-if="item.finishedOn && item.status === 'done'">{{ item.finishedOn }}</small>
					<small v-else-if="item.work.episodes && item.status === 'doing' && watchlist?.has(item.work.tag)">{{ i18n.tsx._kuping.progress({ n: watchlist.get(item.work.tag)!.watched }) }}</small>
					<button v-if="!managing && catalogueCategory(item.work.category, item.work.parent) === 'game'" class="_button" :aria-label="item.work.title + ' · ' + kp.mediaPlayLog" :class="$style.game" :aria-expanded="game?.id === item.work.id" @click="activeGame = item.work.id"><i class="ti ti-device-gamepad" aria-hidden="true"></i> {{ kp.mediaPlayLog }}</button>
					<button v-if="!managing" class="_button" :class="$style.edit" :aria-label="item.work.title + ' · ' + kp.journal" @click="openJournal(item.work.id, load)">
						<i class="ti ti-pencil" aria-hidden="true"></i> {{ journalLabels(item.work.category, item.work.parent)[item.status] }}
					</button>
					<small v-else>{{ journalLabels(item.work.category, item.work.parent)[item.status] }}</small>
				</article>
			</div>
			<p v-else-if="!failed && filter === 'showcase' && !query && !category">{{ kp.journalEmpty }} · <button class="_textButton" @click="filter = 'rated'">{{ kp.rated }}</button></p>
			<p v-else-if="!failed && (query || category || filter !== 'all')">{{ kp.journalEmpty }} · <button class="_textButton" @click="reset">{{ i18n.ts.reset }}</button></p>
			<MkError v-if="failed" @retry="load(!!result?.items.length)"/>
			<MkButton v-else-if="result?.more" rounded full :disabled="loading" @click="load(true)">{{ i18n.ts.showMore }}</MkButton>
		</section>
	</div>
</XFrame>
<MkModalWindow v-if="game" ref="dialog" :width="460" :height="490" @click="closeGame" @esc="closeGame" @close="closeGame" @closed="activeGame = ''">
	<template #header>{{ game.title }}</template>
	<XProgress ref="log" :key="game.id" :workId="game.id" game startEditing :platforms="mediaProfile(game.mediaInfo ?? '').platforms"/>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { catalogueName, catalogueCategories, catalogueCategory } from '@/utility/interest-directory.js';
import * as os from '@/os.js';
import { journalLabels, shelfStates } from '@/utility/work-journal.js';
import { refreshProgress, watchlist, savingProgress, progressLoading, saveProgress, watchFailed } from '@/composables/use-watchlist.js';
import { openJournal } from './kuping-journal.js';
import { computed, useTemplateRef, onActivated, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { instance } from '@/instance.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { rememberWorkStatus } from '@/composables/use-work-interest.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import { useRouter } from '@/router.js';
import { definePage } from '@/page.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import { mediaProfile } from './kuping-media.js';
import XProgress from './kuping-progress.vue';
import XCover from './kuping-cover.vue';
import XFrame from './kuping-frame.vue';
import feed from './community-feed.module.scss';

const kp = i18n.ts._kuping;
const router = useRouter();
const keys = ['want', 'doing', 'done', 'rated'] as const;
const filters = ['all', 'paused', 'dropped', 'showcase'] as const;
const props = defineProps<{ initialFilter?: string }>();
const allFilters = [...keys, ...filters];
const activeGame = ref('');
const dialog = useTemplateRef('dialog');
const log = useTemplateRef('log');

async function closeGame() {
	if (!log.value || await log.value.cancel()) dialog.value?.close();
}

const categories = computed(() => catalogueCategories(instance.interestCategories ?? []));
const category = ref('');
const query = ref('');
const search = ref('');
const sorts = { recent: kp.journalRecent, score: kp.journalScore, finished: kp.journalFinish, started: kp.journalStart };
const sort = ref<keyof typeof sorts>('recent');
const managing = ref(false);
const selected = ref<string[]>([]);
const target = ref<typeof shelfStates[number] | ''>('');
const busy = ref(false);
const labels = { all: i18n.ts.all, ...journalLabels(''), rated: kp.rated, showcase: kp.journalProfile };
const filterLabels = computed(() => ({ ...labels, ...journalLabels(category.value) }));
const filter = ref<typeof allFilters[number]>('all');
watch(() => props.initialFilter, id => {
	filter.value = allFilters.find(key => key === id) ?? 'all';
}, { immediate: true });
const result = shallowRef<entities.WorksLibraryResponse>();
const game = computed(() => result.value?.items.find(item => item.work.id === activeGame.value)?.work);
const failed = ref(false);
const loading = ref(false);
const emptyShelf = computed(() => result.value?.items.length === 0 && !failed.value && !loading.value &&
	!query.value && !search.value && !category.value && filter.value === 'all');

useReadingPosition(useTemplateRef('rootEl'), () => query.value || search.value ? undefined : JSON.stringify([filter.value, category.value, sort.value]), () => {
	return result.value?.more && !loading.value && !failed.value ? load(true) : undefined;
});

let current: AbortController | undefined;
const continuing = computed(() => {
	if (managing.value || watchFailed.value || query.value || category.value || filter.value !== 'all' || !result.value) return [];
	return result.value.items.flatMap(({ work, status }) => {
		const progress = watchlist.value?.get(work.tag);
		const length = Math.max(work.episodes, work.category === 'anime' || work.category === 'tv' ? work.total : 0);
		return status === 'doing' && progress && progress.watched < length && (work.episodes || length > 1) ? [{ work, watched: progress.watched, length }] : [];
	}).slice(0, 2);
});

async function advance(tag: string, watched: number) {
	if (progressLoading.value || savingProgress.value) return;
	await refreshProgress();
	const progress = watchlist.value?.get(tag);
	if (!watchFailed.value && progress?.watched === watched) {
		await saveProgress(tag, { ...progress, watched: watched + 1 });
	}
}

async function load(append = false, refreshing = false) {
	current?.abort();
	const request = current = new AbortController();
	const timer = window.setTimeout(() => request.abort(), 15000);
	loading.value = true;
	failed.value = false;
	const items = append && result.value ? result.value.items : [];
	if (!append && !refreshing && result.value) result.value = { ...result.value, items, more: false };
	try {
		const page = await misskeyApi('works/library', { query: search.value, category: category.value, sort: sort.value, filter: filter.value, offset: items.length }, undefined, request.signal);
		if (!request.signal.aborted) {
			const seen = new Set(items.map(item => item.work.id));
			result.value = { ...page, items: [...items, ...page.items.filter(item => !seen.has(item.work.id))] };
		}
	} catch {
		if (current === request) failed.value = true;
	} finally {
		window.clearTimeout(timer);
		if (current === request) {
			loading.value = false;
			current = undefined;
		}
	}
}

function manage(active: boolean) {
	activeGame.value = '';
	managing.value = active;
	selected.value = [];
	target.value = '';
}

function selectPage() {
	selected.value = selected.value.length ? [] : (result.value?.items ?? []).slice(0, 24).map(item => item.work.id);
}

function reset() {
	manage(false);
	category.value = query.value = search.value = '';
	filter.value = 'all';
}

async function apply() {
	const status = target.value;
	if (busy.value || !status || !result.value) return;
	const items = result.value.items.filter(item => selected.value.includes(item.work.id)).map(item => ({
		workId: item.work.id, version: item.version, status,
	}));
	if (!items.length || items.length !== selected.value.length) return;
	busy.value = true;
	try {
		if ((await os.confirm({ type: 'question', text: i18n.tsx._kuping.journalBatchAsk({ n: items.length, state: filterLabels.value[status] }) })).canceled) return;
		await misskeyApi('works/update-library', { items });
		for (const item of items) rememberWorkStatus(item.workId, item.status);
		manage(false);
		os.success();
		await load();
	} catch (err) {
		if (err && typeof err === 'object' && 'code' in err && err.code === 'LIBRARY_CHANGED') {
			await os.alert({ type: 'warning', text: kp.ratingStale });
			manage(false);
			await load();
		} else os.alert({ type: 'error', text: i18n.ts.tryAgain });
	} finally {
		busy.value = false;
	}
}

watch(filter, value => {
	if (router.currentRoute.value.path !== '/works/library' || value === (props.initialFilter ?? 'all')) return;
	router.replace('/works/library', { query: value === 'all' ? {} : { filter: value } });
});

watch(query, (value, _, cleanup) => {
	const timer = window.setTimeout(() => { search.value = value.trim(); }, 250);
	cleanup(() => window.clearTimeout(timer));
});
watch([filter, sort, category, search], () => {
	manage(false);
	void load();
}, { immediate: true });
void refreshProgress();
onActivated(() => {
	void refreshProgress();
	if (result.value && !loading.value && !managing.value) void load(false, true);
});
onUnmounted(() => current?.abort());
definePage(() => ({ title: kp.library, icon: 'ti ti-books' }));
</script>

<style lang="scss" module>
.card {
	padding: clamp(14px, 3vw, 22px);
	small { display: block; color: var(--home-muted, var(--MI_THEME-fg)); font-size: 12px; margin-top: 4px; }
}
.heading {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 8px;
	margin-bottom: 12px;
	i { color: var(--MI_THEME-accent); }
	a { font-size: 14px; padding-block: 8px; }
}
.continuing {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
	gap: 16px 28px;
	> div, a:first-child { display: grid; align-items: center; gap: 12px; }
	> div { grid-template-columns: minmax(0, 1fr) auto; }
	a:first-child { grid-template-columns: 48px minmax(0, 1fr); }
	strong { display: block; font-size: 14px; }
	progress { display: block; width: 100%; margin-top: 5px; height: 6px; accent-color: var(--MI_THEME-accent); }
	button { min-width: 48px; min-height: 40px; font-weight: 600; }
}
.resume {
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 50%;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}
.continuing button, .owner button {
	border-radius: 24px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	padding-inline: 14px;
}
.owner { display: flex; align-items: center; gap: 12px; overflow-wrap: anywhere; }
.owner {
	> div { min-width: 0; }
	button { margin-left: auto; flex: none; min-height: 44px; font-size: 14px; }
}
.tools, .line { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-block: 8px; }
.tools input, .card select {
	background: var(--MI_THEME-bg);
	border-radius: 12px;
	border: 1px solid transparent;
	color: inherit;
	font-size: 16px;
	min-height: 42px;
	padding-inline: 10px;
	min-width: 0;
}
.tools input { flex: 1 1 180px; }
.tools select { flex: 1; }
.batch {
	position: sticky;
	top: 60px;
	z-index: 2;
	background: var(--MI_THEME-panel);
	padding-block: 4px 10px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	font-size: 14px;
}
.line { justify-content: space-between; button { min-height: 40px; } }
.pick {
	position: relative;
	display: block;
	cursor: pointer;
	input { position: absolute; z-index: 1; right: 4px; top: 4px; width: 22px; height: 22px; accent-color: var(--MI_THEME-accent); }
	&:has(:checked) > div { outline: 3px solid var(--MI_THEME-accent); }
}
.game { min-height: 32px; font-size: 12px; color: var(--MI_THEME-accent); text-align: left; }
.edit { display: block; width: 100%; color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); border-radius: 20px; margin-top: auto; min-height: 38px; font-size: 13px; }
.grid article { display: flex; flex-direction: column; min-width: 0; small:last-of-type:not(:has(+ .game)) { margin-bottom: 7px; } }
.avatar { width: 44px; height: 44px; flex: none; }
.stats {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	border-top: 1px solid var(--MI_THEME-divider);
	margin-top: 16px;
	padding-top: 14px;
	strong { font-size: 21px; }
	button { min-height: 54px; border-radius: 10px; }
	gap: 4px;
	[aria-pressed=true] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); small { color: inherit; } }
}
.tabs {
	justify-content: safe center;
	min-height: 44px;
	margin-top: -8px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	border-radius: 0;
	button { padding-inline: 10px; font-size: 14px; min-height: 44px; }
}
.grid {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 18px 12px;
	margin-block: 16px;
	strong { display: block; font-size: 14px; margin-top: 7px; }
	b { color: var(--MI_THEME-warn); }
}
@media (max-width: 620px) {
	.tabs {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		padding-block: 6px;
		gap: 4px;
		button {
			padding-inline: 2px;
			font-size: 13px;
			border-radius: 12px;
			overflow-wrap: anywhere;
			&[aria-pressed=true] {
				background: var(--MI_THEME-accentedBg);
				&::after { display: none; }
			}
		}
	}
	.tools input { flex-basis: 100%; }
	.line { gap: 4px; font-size: 13px; }
	.grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 9px; }
}
@media (max-width: 360px) {
	.owner { gap: 7px; }
	.owner button { padding-inline: 9px; }
	.game i { display: none; }
	.grid { gap: 14px 7px; }
}
</style>
