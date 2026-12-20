<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="people.length || work.category === 'anime'" class="_panel" :class="$style.panel">
	<h2><i class="ti ti-users-group" aria-hidden="true"></i>{{ kp.peopleTitle }} <small>{{ fullOpen && catalog ? catalog.total : people.length }}</small></h2>
	<template v-if="fullOpen">
		<div :class="$style.creditTools">
			<div :class="$style.creditGroups" role="group" :aria-label="kp.creditsFilterGroup">
				<button
					v-for="tab in creditGroupTabs"
					:key="tab.value"
					type="button"
					class="_button"
					:class="{ [$style.selectedGroup]: creditGroup === tab.value }"
					:aria-pressed="creditGroup === tab.value"
					@click="selectCreditGroup(tab.value)"
				>{{ tab.label }}</button>
			</div>
			<div :class="$style.creditFilters">
				<div :class="$style.creditSearch">
					<label :for="searchId">{{ kp.creditsSearch }}</label>
					<div :class="$style.searchField">
						<i class="ti ti-search" aria-hidden="true"></i>
						<input :id="searchId" v-model="creditQuery" type="search" :placeholder="kp.creditsSearch">
						<button v-if="creditQuery" type="button" class="_button" :aria-label="i18n.ts.clear" @click="creditQuery = ''"><i class="ti ti-x" aria-hidden="true"></i></button>
					</div>
				</div>
				<label>{{ kp.creditsFilterJob }}
					<select v-model="jobFilter" :disabled="creditsLoading && !catalog">
						<option value="">{{ kp.creditsAllJobs }}</option>
						<option v-for="job in jobOptions" :key="job" :value="job">{{ creditLabel(job) }}</option>
					</select>
				</label>
			</div>
		</div>
		<MkLoading v-if="creditsLoading"/>
		<MkError v-else-if="creditsFailed" @retry="loadCredits"/>
		<template v-else-if="catalog">
			<div v-if="catalog.items.length" :class="$style.people">
				<MkA v-for="person in catalog.items" :key="person.key" :to="'/works/' + work.id + '/people/' + person.key">
					<XFace :role="person"/>
					<span>{{ person.name }}<small>{{ person.jobs.map(creditLabel).join(' · ') }}</small></span>
				</MkA>
			</div>
			<p v-if="creditsRefreshing" :class="$style.refreshing" aria-live="polite">{{ kp.creditsRefreshing }}</p>
			<p v-else-if="!catalog.items.length" :class="$style.empty">{{ hasCreditFilters ? kp.creditsNoMatch : kp.creditsEmpty }}</p>
			<p v-if="catalog.items.length" :class="$style.creditProgress" aria-live="polite">{{ fmt.creditsProgress({ shown: catalog.items.length, total: catalog.total }) }}</p>
			<button v-if="catalog.items.length < catalog.total" class="_textButton" :class="$style.more" :disabled="moreLoading || creditsRefreshing" @click="loadMore">{{ moreLoading ? i18n.ts.loading : i18n.ts.loadMore }}</button>
			<MkError v-if="moreFailed" @retry="loadMore"/>
		</template>
		<button class="_textButton" :class="$style.more" :aria-expanded="true" @click="closeCredits">{{ i18n.ts.showLess }}</button>
	</template>
	<template v-else>
		<div :class="$style.people">
			<MkA v-for="person in people.slice(0, allPeople ? undefined : 6)" :key="person.key" :to="'/works/' + work.id + '/people/' + person.key">
				<XFace :role="person"/>
				<span>{{ person.name }}<small>{{ person.jobs.map(creditLabel).join(' · ') }}</small></span>
			</MkA>
		</div>
		<p v-if="work.category === 'anime' && !people.length" :class="$style.empty" role="status">{{ kp.creditsEmpty }}</p>
		<button v-if="work.category === 'anime'" class="_textButton" :aria-expanded="false" @click="openCredits">{{ kp.creditsAll }}</button>
		<button v-else-if="people.length > 6" class="_textButton" :aria-label="kp.peopleTitle + ' · ' + (allPeople ? i18n.ts.showLess : kp.castMore)" :aria-expanded="allPeople" @click="allPeople = !allPeople">{{ allPeople ? i18n.ts.showLess : kp.castMore }}</button>
	</template>
</section>
<section v-if="seriesRelations.length || crossMediaRelations.length" class="_panel" :class="$style.panel">
	<div v-if="seriesRelations.length" :class="$style.relationGroup">
		<h2><i class="ti ti-hierarchy-2" aria-hidden="true"></i>{{ kp.seriesTitle }} <small>{{ seriesRelations.length }}</small></h2>
		<div :class="$style.relations">
			<template v-for="item in seriesRelations" :key="item.relation + ':' + item.id">
				<MkA v-if="item.workId" :class="$style.relationCard" :to="'/works/' + item.workId">
					<XCover :work="item"/>
					<span :class="$style.relationCopy">
						<small :class="$style.relationKind">{{ relationLabel(item.relation) }}</small>
						<strong>{{ item.title }}</strong>
						<small v-if="item.categoryName || item.year">{{ [item.categoryName, item.year || ''].filter(Boolean).join(' · ') }}</small>
					</span>
					<i class="ti ti-chevron-right" aria-hidden="true"></i>
				</MkA>
				<a v-else :class="$style.relationCard" :href="'https://bgm.tv/subject/' + item.id" rel="noopener noreferrer" target="_blank">
					<XCover :work="item"/>
					<span :class="$style.relationCopy">
						<small :class="$style.relationKind">{{ relationLabel(item.relation) }}</small>
						<strong>{{ item.title }}</strong>
						<small v-if="item.categoryName || item.year">{{ [item.categoryName, item.year || ''].filter(Boolean).join(' · ') }}</small>
						<small>Bangumi <i class="ti ti-external-link" aria-hidden="true"></i></small>
					</span>
					<i class="ti ti-chevron-right" aria-hidden="true"></i>
				</a>
			</template>
		</div>
	</div>
	<div v-if="crossMediaRelations.length" :class="$style.relationGroup">
		<h2><i class="ti ti-switch-horizontal" aria-hidden="true"></i>{{ kp.crossMediaTitle }} <small>{{ crossMediaRelations.length }}</small></h2>
		<div :class="$style.relations">
			<template v-for="item in crossMediaRelations" :key="item.relation + ':' + item.id">
				<MkA v-if="item.workId" :class="$style.relationCard" :to="'/works/' + item.workId">
					<XCover :work="item"/>
					<span :class="$style.relationCopy">
						<small :class="$style.relationKind">{{ relationLabel(item.relation) }}</small>
						<strong>{{ item.title }}</strong>
						<small v-if="item.categoryName || item.year">{{ [item.categoryName, item.year || ''].filter(Boolean).join(' · ') }}</small>
					</span>
					<i class="ti ti-chevron-right" aria-hidden="true"></i>
				</MkA>
				<a v-else :class="$style.relationCard" :href="'https://bgm.tv/subject/' + item.id" rel="noopener noreferrer" target="_blank">
					<XCover :work="item"/>
					<span :class="$style.relationCopy">
						<small :class="$style.relationKind">{{ relationLabel(item.relation) }}</small>
						<strong>{{ item.title }}</strong>
						<small v-if="item.categoryName || item.year">{{ [item.categoryName, item.year || ''].filter(Boolean).join(' · ') }}</small>
						<small>Bangumi <i class="ti ti-external-link" aria-hidden="true"></i></small>
					</span>
					<i class="ti ti-chevron-right" aria-hidden="true"></i>
				</a>
			</template>
		</div>
	</div>
</section>
<section v-if="showVolumeShelf" class="_panel" :class="$style.panel">
	<h2><i class="ti ti-stack-2" aria-hidden="true"></i>{{ kp.volumeShelf }} <small>{{ work.volumes.length }}</small></h2>
	<p v-if="!work.volumes.length" :class="$style.empty">{{ kp.volumeNoInfo }}</p>
	<template v-else>
	<div v-if="allVolumes" :class="$style.volumeTools">
		<input v-model="volumeQuery" type="search" :placeholder="kp.volumeSearch" :aria-label="kp.volumeSearch">
		<button v-if="volumeQuery" class="_textButton" @click="volumeQuery = ''">{{ i18n.ts.clear }}</button>
		<small role="status">{{ filteredVolumes.length ? fmt.volumeShown({ shown: visibleVolumes.length, total: filteredVolumes.length }) : kp.volumeNoMatch }}</small>
	</div>
	<div :class="$style.shelf">
		<div v-for="volume in visibleVolumes" :key="volume.id" :class="$style.volume">
			<MkA v-if="volume.workId" :to="'/works/' + volume.workId">
				<XCover :work="volume"/>
				<span>{{ volume.title }}<small v-if="volume.releaseDate">{{ volume.releaseDate }}</small></span>
			</MkA>
			<a v-else :href="'https://bgm.tv/subject/' + volume.id" rel="noopener noreferrer" target="_blank">
				<XCover :work="volume"/>
				<span>{{ volume.title }}<small v-if="volume.releaseDate">{{ volume.releaseDate }}</small><small>Bangumi <i class="ti ti-external-link" aria-hidden="true"></i></small></span>
			</a>
			<button
				class="_textButton"
				:aria-label="kp.volumeDetails + ' · ' + volume.title"
				:aria-expanded="selected?.id === volume.id"
				:aria-controls="selected?.id === volume.id ? 'volume-details' : undefined"
				@click="toggleVolume(volume)"
			>{{ kp.volumeDetails }}</button>
		</div>
	</div>
	<button v-if="allVolumes && visibleVolumes.length < filteredVolumes.length" class="_textButton" @click="volumeLimit += volumeBatch">{{ i18n.ts.loadMore }}</button>
	<button v-if="work.volumes.length > 6" class="_textButton" :aria-label="kp.volumeShelf + ' · ' + (allVolumes ? i18n.ts.showLess : kp.castMore)" :aria-expanded="allVolumes" @click="allVolumes = !allVolumes">{{ allVolumes ? i18n.ts.showLess : kp.castMore }}</button>
	<div v-if="selected" id="volume-details" :class="$style.volumeDetail" role="region" :aria-label="kp.volumeDetails + ' · ' + selected.title">
		<header>
			<strong>{{ selected.title }}</strong>
			<button class="_button" :aria-label="i18n.ts.close" @click="closeVolume"><i class="ti ti-x" aria-hidden="true"></i></button>
		</header>
		<MkLoading v-if="volumeLoading && !hasInfo"/>
		<template v-else>
			<dl v-if="hasInfo">
				<template v-if="displayVolume.releaseDate"><dt>{{ kp.volumeReleaseDate }}</dt><dd>{{ displayVolume.releaseDate }}</dd></template>
				<template v-if="displayVolume.isbn"><dt>{{ kp.mediaIsbn }}</dt><dd>{{ displayVolume.isbn }}</dd></template>
				<template v-if="displayVolume.pages"><dt>{{ kp.mediaPages }}</dt><dd>{{ displayVolume.pages }}</dd></template>
			</dl>
			<p v-if="displayVolume.summary" :class="$style.summary"><b>{{ kp.volumeSummary }}</b><br>{{ displayVolume.summary }}</p>
			<p v-if="volumeFailed && !hasInfo">{{ kp.volumeNoInfo }}</p>
			<MkError v-if="volumeFailed && hasInfo" @retry="loadSelectedVolume"/>
			<MkA v-if="selected.workId" class="_link" :to="'/works/' + selected.workId">{{ selected.title }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			<a v-else class="_link" :href="'https://bgm.tv/subject/' + selected.id" rel="noopener noreferrer" target="_blank">Bangumi <i class="ti ti-external-link" aria-hidden="true"></i></a>
		</template>
	</div>
	</template>
</section>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, shallowRef, useId, watch } from 'vue';
import type { entities } from 'misskey-js';
import XCover from './kuping-cover.vue';
import XFace from './kuping-face.vue';
import { groupPeople } from './kuping-people.js';
import { creditLabel, relationGroup, relationLabel } from './kuping-media.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Volume = entities.WorksShowResponse['volumes'][number];
type CreditGroup = 'all' | 'creative' | 'voice' | 'production' | 'music' | 'other';
const props = defineProps<{ work: entities.WorksShowResponse }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const searchId = 'kuping-credit-search-' + useId();
const people = computed(() => groupPeople(props.work.credits ?? []));
const showVolumeShelf = computed(() => (props.work.volumes?.length ?? 0) > 0 || ['manga', 'novel'].includes(props.work.category));
const seriesRelations = computed(() => (props.work.workRelations ?? []).filter(item => relationGroup(item.relation) === 'series'));
const crossMediaRelations = computed(() => (props.work.workRelations ?? []).filter(item => relationGroup(item.relation) === 'crossMedia'));
const allPeople = ref(false);
const fullOpen = ref(false);
const jobFilter = ref('');
const creditGroup = ref<CreditGroup>('all');
const creditQuery = ref('');
const catalog = shallowRef<entities.WorksCreditsResponse>();
const creditsLoading = ref(false);
const creditsFailed = ref(false);
const moreLoading = ref(false);
const moreFailed = ref(false);
const creditsRefreshing = ref(false);
const allVolumes = ref(false);
const volumeBatch = 24;
const volumeLimit = ref(volumeBatch);
const volumeQuery = ref('');
const creditGroupTabs = computed<{ value: CreditGroup; label: string }[]>(() => [
	{ value: 'all', label: kp.creditsGroupAll },
	{ value: 'creative', label: kp.creditsGroupCreative },
	{ value: 'voice', label: kp.creditsGroupVoice },
	{ value: 'production', label: kp.creditsGroupProduction },
	{ value: 'music', label: kp.creditsGroupMusic },
	{ value: 'other', label: kp.creditsGroupOther },
]);
const jobOptions = computed(() => {
	if (!catalog.value) return [];
	const group = creditGroup.value;
	if (group === 'all') return catalog.value.jobs;
	return catalog.value.jobs.filter(job => catalog.value?.jobGroups?.[group]?.includes(job));
});
const hasCreditFilters = computed(() => creditGroup.value !== 'all' || Boolean(jobFilter.value) || Boolean(creditQuery.value.trim()));
const filteredVolumes = computed(() => {
	const volumes = props.work.volumes ?? [];
	const query = volumeQuery.value.normalize('NFKC').trim().toLowerCase();
	if (!query) return volumes;
	const isbn = query.replace(/[\s-]/g, '');
	return volumes.filter(volume => {
		const title = volume.title.normalize('NFKC').toLowerCase();
		if (/^\d{1,4}$/.test(query)) {
			const number = title.match(/(?:第\s*|vol\.?\s*|\()(\d+)\b/)?.[1] ?? title.match(/\d+/g)?.at(-1);
			return Number(number) === Number(query);
		}
		return title.includes(query) || (isbn.length >= 5 && (volume.isbn ?? '').toLowerCase().replace(/[\s-]/g, '').includes(isbn));
	});
});
const visibleVolumes = computed(() => filteredVolumes.value.slice(0, allVolumes.value ? volumeLimit.value : 6));
const selected = ref<Volume>();
const loaded = shallowRef<entities.WorksVolumeResponse>();
const volumeLoading = ref(false);
const volumeFailed = ref(false);
let volumeRequest: AbortController | undefined;
const displayVolume = computed(() => ({ ...selected.value, ...loaded.value }));
const hasInfo = computed(() => Boolean(displayVolume.value.releaseDate || displayVolume.value.isbn || displayVolume.value.pages || displayVolume.value.summary));
let creditsRequest: AbortController | undefined;
let creditsRefreshTimer: number | undefined;
let creditSearchTimer: number | undefined;
let creditsRefreshPolls = 0;

function clearCreditsRefreshTimer() {
	if (creditsRefreshTimer != null) window.clearTimeout(creditsRefreshTimer);
	creditsRefreshTimer = undefined;
}

function clearCreditSearchTimer() {
	if (creditSearchTimer != null) window.clearTimeout(creditSearchTimer);
	creditSearchTimer = undefined;
}

function creditRequestParams(offset: number) {
	const query = creditQuery.value.trim();
	const group = creditGroup.value === 'all' ? undefined : creditGroup.value;
	return {
		workId: props.work.id,
		...(jobFilter.value ? { job: jobFilter.value } : {}),
		...(group ? { group } : {}),
		...(query ? { query } : {}),
		offset,
		limit: 60,
	};
}

function selectCreditGroup(group: CreditGroup) {
	if (creditGroup.value === group) return;
	creditGroup.value = group;
	if (jobFilter.value) {
		jobFilter.value = '';
	} else if (fullOpen.value) {
		void requestCredits(0);
	}
}

function scheduleCreditsRefresh() {
	clearCreditsRefreshTimer();
	if (!fullOpen.value || !creditsRefreshing.value) return;
	if (creditsRefreshPolls >= 12) {
		creditsRefreshing.value = false;
		return;
	}
	creditsRefreshPolls++;
	creditsRefreshTimer = window.setTimeout(() => {
		creditsRefreshTimer = undefined;
		void pollCreditsRefresh();
	}, 1500);
}

function openCredits() {
	fullOpen.value = true;
	creditsRefreshPolls = 0;
	void requestCredits(0);
}

function closeCredits() {
	clearCreditsRefreshTimer();
	clearCreditSearchTimer();
	creditsRequest?.abort();
	creditsRequest = undefined;
	fullOpen.value = false;
	creditsLoading.value = false;
	creditsFailed.value = false;
	moreLoading.value = false;
	moreFailed.value = false;
}

async function loadCredits() {
	await requestCredits(0);
}

async function loadMore() {
	if (!catalog.value || moreLoading.value || creditsRefreshing.value || catalog.value.items.length >= catalog.value.total) return;
	await requestCredits(catalog.value.items.length);
}

async function requestCredits(offset: number) {
	clearCreditsRefreshTimer();
	creditsRequest?.abort();
	const current = new AbortController();
	creditsRequest = current;
	const timeout = window.setTimeout(() => current.abort(), 15000);
	const append = offset > 0 && catalog.value != null;
	creditsLoading.value = !append;
	moreLoading.value = append;
	moreFailed.value = false;
	if (!append) {
		creditsFailed.value = false;
		creditsRefreshing.value = false;
		creditsRefreshPolls = 0;
	}
	try {
		const result = await misskeyApi('works/credits', creditRequestParams(offset), undefined, current.signal);
		if (creditsRequest !== current) return;
		if (append && catalog.value) {
			const seen = new Set(catalog.value.items.map(person => person.key));
			catalog.value = { ...result, items: [...catalog.value.items, ...result.items.filter(person => !seen.has(person.key))] };
		} else {
			catalog.value = result;
		}
		if (result.refreshPending) {
			creditsRefreshing.value = true;
			scheduleCreditsRefresh();
		} else {
			creditsRefreshing.value = false;
		}
	} catch {
		if (creditsRequest !== current) return;
		if (append) moreFailed.value = true;
		else {
			creditsFailed.value = true;
			creditsRefreshing.value = false;
		}
	} finally {
		window.clearTimeout(timeout);
		if (creditsRequest === current) {
			creditsRequest = undefined;
			creditsLoading.value = false;
			moreLoading.value = false;
		}
	}
}

async function pollCreditsRefresh() {
	if (!fullOpen.value || !catalog.value || moreLoading.value || creditsLoading.value) {
		scheduleCreditsRefresh();
		return;
	}
	creditsRequest?.abort();
	const current = new AbortController();
	creditsRequest = current;
	const timeout = window.setTimeout(() => current.abort(), 15000);
	try {
		const result = await misskeyApi('works/credits', creditRequestParams(0), undefined, current.signal);
		if (creditsRequest !== current) return;
		catalog.value = result;
		creditsRefreshing.value = Boolean(result.refreshPending);
		if (creditsRefreshing.value) scheduleCreditsRefresh();
	} catch {
		if (creditsRequest === current) creditsRefreshing.value = false;
	} finally {
		window.clearTimeout(timeout);
		if (creditsRequest === current) creditsRequest = undefined;
	}
}

function closeVolume() {
	volumeRequest?.abort();
	volumeRequest = undefined;
	selected.value = undefined;
	loaded.value = undefined;
	volumeLoading.value = false;
	volumeFailed.value = false;
}

function toggleVolume(volume: Volume) {
	if (selected.value?.id === volume.id) {
		closeVolume();
		return;
	}
	selected.value = volume;
	loaded.value = undefined;
	void loadVolumeDetails(volume);
}

async function loadSelectedVolume() {
	if (selected.value) await loadVolumeDetails(selected.value);
}

async function loadVolumeDetails(volume: Volume) {
	volumeRequest?.abort();
	const current = new AbortController();
	volumeRequest = current;
	const timeout = window.setTimeout(() => current.abort(), 15000);
	volumeLoading.value = true;
	volumeFailed.value = false;
	try {
		const result = await misskeyApi('works/volume', { workId: props.work.id, volumeId: volume.id }, undefined, current.signal);
		if (volumeRequest === current) loaded.value = result;
	} catch {
		if (volumeRequest === current) volumeFailed.value = true;
	} finally {
		window.clearTimeout(timeout);
		if (volumeRequest === current) volumeLoading.value = false;
	}
}

watch(jobFilter, () => {
	if (fullOpen.value) void requestCredits(0);
});
watch(creditQuery, () => {
	clearCreditSearchTimer();
	if (!fullOpen.value) return;
	creditSearchTimer = window.setTimeout(() => {
		creditSearchTimer = undefined;
		if (fullOpen.value) void requestCredits(0);
	}, 240);
});
watch(allVolumes, open => {
	if (!open) volumeQuery.value = '';
});
watch([allVolumes, volumeQuery], () => { volumeLimit.value = volumeBatch; });
watch(visibleVolumes, volumes => {
	if (selected.value && !volumes.some(volume => volume.id === selected.value?.id)) closeVolume();
});
watch(() => props.work.id, () => {
	allVolumes.value = false;
	closeVolume();
	closeCredits();
	creditsRefreshing.value = false;
	creditsRefreshPolls = 0;
	jobFilter.value = '';
	creditGroup.value = 'all';
	creditQuery.value = '';
	catalog.value = undefined;
});
onUnmounted(() => {
	volumeRequest?.abort();
	creditsRequest?.abort();
	clearCreditsRefreshTimer();
	clearCreditSearchTimer();
});
</script>

<style lang="scss" module>
.panel {
	padding: clamp(14px, 3vw, 20px);
	box-shadow: var(--home-shadow);
	container-type: inline-size;

	h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 16px; font-size: 1.07rem; }
	i { color: var(--MI_THEME-accent); }
	small { color: var(--MI_THEME-fgTransparentWeak); font-weight: normal; font-size: .84rem; }
	button { display: block; margin: 10px auto -8px; min-height: 40px; }
	a { min-width: 0; overflow-wrap: anywhere; font-size: .92rem; }
	a:hover, a:focus-visible { color: var(--MI_THEME-accent); }
}
.people {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
	gap: 16px 10px;

	a { display: flex; align-items: center; gap: 10px; }
	small { display: block; margin-top: 4px; }
}
.creditTools {
	display: grid;
	gap: 12px;
	margin-bottom: 16px;
}
.creditGroups {
	display: flex;
	gap: 5px;
	overflow-x: auto;
	padding: 3px;
	border-radius: calc(var(--MI-radius) + 3px);
	background: var(--MI_THEME-buttonBg);
	scrollbar-width: none;

	button {
		flex: 0 0 auto;
		min-height: 36px;
		margin: 0;
		padding: 6px 12px;
		border-radius: var(--MI-radius);
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: .86rem;
		font-weight: 600;
		white-space: nowrap;
	}
}
.creditGroups button.selectedGroup {
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-accent);
	box-shadow: 0 1px 3px color-mix(in srgb, var(--MI_THEME-fg) 14%, transparent);
}
.creditFilters {
	display: grid;
	grid-template-columns: minmax(180px, 1fr) minmax(160px, .8fr);
	align-items: end;
	gap: 10px 14px;

	label { color: var(--MI_THEME-fgTransparentWeak); font-size: .86rem; }
	select {
		display: block;
		width: 100%;
		min-width: 0;
		height: 40px;
		margin-top: 5px;
		padding-inline: 10px;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 10px;
		background: var(--MI_THEME-bg);
		color: inherit;
		font-size: 14px;
	}
}
.creditSearch {
	min-width: 0;

	label { display: block; }
}
.searchField {
	display: grid;
	grid-template-columns: 18px minmax(0, 1fr) auto;
	align-items: center;
	gap: 6px;
	min-height: 40px;
	margin-top: 5px;
	padding-inline: 10px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 10px;
	background: var(--MI_THEME-bg);

	&:focus-within { border-color: var(--MI_THEME-accent); }
	> i { color: var(--MI_THEME-fgTransparentWeak); font-size: .9rem; }
	input {
		width: 100%;
		min-width: 0;
		height: 38px;
		padding: 0;
		border: 0;
		outline: 0;
		background: transparent;
		color: inherit;
		font-size: 14px;
		appearance: none;

		&::-webkit-search-cancel-button { display: none; }
	}
	button {
		display: grid;
		place-items: center;
		width: 28px;
		min-width: 28px;
		height: 28px;
		margin: 0;
		border-radius: 50%;
		color: var(--MI_THEME-fgTransparentWeak);
	}
}
.creditProgress {
	margin: 14px 0 0;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: .86rem;
	text-align: center;
}
.refreshing { margin: 8px 0 0; color: var(--MI_THEME-accent); font-size: .86rem; }
.empty { margin: 8px 0 0; color: var(--MI_THEME-fgTransparentWeak); }
.more {
	display: block;
	margin: 10px auto 0;
	min-height: 40px;
}
.relationGroup + .relationGroup {
	margin-top: 22px;
	padding-top: 20px;
	border-top: 1px solid var(--MI_THEME-divider);
}
.relations {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
	gap: 10px;
}
.relationCard {
	display: grid;
	grid-template-columns: 58px minmax(0, 1fr) auto;
	align-items: center;
	gap: 10px;
	padding: 10px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-bg);
	&:hover, &:focus-visible { border-color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); }
}
.relationCopy {
	display: flex;
	flex-direction: column;
	gap: 3px;
	min-width: 0;
	strong { line-height: 1.4; }
}
.relationGroup .relationKind {
	align-self: flex-start;
	padding: 1px 7px;
	border-radius: 999px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
	line-height: 1.5;
}
.volumeTools {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
	margin-bottom: 14px;
	input {
		flex: 1 1 220px;
		min-width: 0;
		padding: 10px;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: var(--MI-radius);
		color: inherit;
		background: var(--MI_THEME-bg);
	}
	button { margin: 0; }
}
.shelf {
	display: grid;
	grid-template-columns: repeat(6, minmax(0, 1fr));
	gap: 18px 12px;
	.volume { min-width: 0; }
	.volume > a { display: block; }
	.volume > button {
		margin: 4px 0 0;
		width: 100%;
		min-height: 34px;
		padding: 3px;
		font-size: 12px;
		color: var(--MI_THEME-accent);
	}
	span { display: block; margin-top: 7px; }
	small { display: block; margin-top: 3px; line-height: 1.35; }
}
.volumeDetail {
	margin-top: 16px;
	padding: 14px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-bg);
	header { display: flex; align-items: center; gap: 12px; justify-content: space-between; }
	header button { margin: 0; min-width: 38px; }
	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 6px 14px;
		margin: 12px 0;
	}
	dt { color: var(--MI_THEME-fgTransparentWeak); }
	dd { margin: 0; }
	> a { display: inline-block; margin-top: 10px; }
}
.summary { line-height: 1.65; margin: 10px 0; white-space: pre-line; }
@container (max-width: 550px) {
	.shelf { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	.creditFilters { grid-template-columns: 1fr; }
}
</style>
