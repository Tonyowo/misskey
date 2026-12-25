<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="$style.header">
			<div :class="[feed.bar, $style.bar]">
				<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
				<MkInput ref="field" v-model="input" autofocus type="search" :maxLength="100" :ariaLabel="i18n.ts.search" :placeholder="notesSearchAvailable && usersSearchAvailable ? labels.placeholder : i18n.ts.search" @enter="submit(input)">
					<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
					<template v-if="input" #suffix>
						<button type="button" class="_button" :class="$style.clear" :aria-label="i18n.ts.clear" @click="clearInput"><i class="ti ti-x" aria-hidden="true"></i></button>
					</template>
				</MkInput>
				<button class="_textButton" :class="$style.submit" :disabled="!input.trim()" @click="submit(input)">{{ i18n.ts.search }}</button>
			</div>
			<div ref="tabBar" :class="[feed.tabs, $style.tabs]">
				<button v-for="item in tabs" :key="item.key" class="_button" :aria-pressed="tab === item.key" @click="tab = item.key">{{ item.title }}</button>
			</div>
		</div>
	</template>
	<div :class="feed.feed">
		<MkInfo v-if="!notesSearchAvailable || !usersSearchAvailable">
			{{ i18n.tsx._communityContent.searchScope({ scope: searchScope }) }}
			<button v-if="tab !== 'topics'" class="_textButton" @click="tab = 'topics'">{{ i18n.ts._communityContent.searchTopics }}</button>
		</MkInfo>
		<div v-if="suggestions.length" :class="$style.chips">
			<button v-for="word in suggestions" :key="word" class="_button _nowrap" @click="submit(word)"><i class="ti ti-history" aria-hidden="true"></i> {{ word }}</button>
		</div>
		<MkInfo v-if="failed" warn>{{ labels.storageError }}</MkInfo>
		<details v-if="canRefine" ref="options" class="_panel" :class="$style.options">
			<summary>
				<i class="ti ti-adjustments" aria-hidden="true"></i>{{ i18n.ts.filter }}
				<span v-if="applied" class="_nowrap">{{ applied.label }}</span>
				<i class="ti ti-chevron-down" aria-hidden="true"></i>
			</summary>
			<form @submit.prevent="applyOptions">
				<div :class="$style.row">
					<button type="button" class="_textButton _nowrap" :aria-label="author ? i18n.ts.selectUser + ' @' + author.username : undefined" @click="chooseAuthor">{{ author ? '@' + author.username : i18n.ts.selectUser }}</button>
					<button v-if="author" type="button" class="_textButton" @click="author = null">{{ i18n.ts.clear }}</button>
					<button v-else-if="$i" type="button" class="_textButton" @click="author = $i">{{ i18n.ts.selectSelf }}</button>
				</div>
				<div :class="$style.dates">
					<label>{{ i18n.ts._search.postFrom }}<input v-model="start" type="date" :max="end || undefined"/></label>
					<label>{{ i18n.ts._search.postTo }}<input v-model="end" type="date" :min="start || undefined"/></label>
				</div>
				<div :class="$style.row">
					<button type="button" class="_textButton" @click="resetOptions">{{ i18n.ts.reset }}</button>
					<button type="submit" class="_textButton">{{ i18n.ts.apply }}</button>
				</div>
			</form>
		</details>
		<XResults v-if="query" :key="JSON.stringify([query, tab, filter, constraints, revision, tabs])" :constraints="constraints" :covers="covers" :query="query" :tab="tab" :tabs="tabs" :filter="filter" :session="session" @filter="filter = $event" @select="tab = $event"/>
		<section v-else-if="typing" class="_panel" :class="[$style.panel, $style.matches]">
			<button type="button" class="_button" @click="submit(input)"><i class="ti ti-search" aria-hidden="true"></i><strong class="_nowrap">{{ i18n.ts.search }} {{ typing }}</strong></button>
			<MkA v-for="work in works" :key="'work-' + work.id" :to="'/works/' + work.id">
				<XCover :work="work" :class="$style.poster"/>
				<strong class="_nowrap">{{ work.title }}</strong>
				<small>{{ [catalogueName(work.category, work.categoryName, work.parent), work.year].filter(Boolean).join(' · ') }}</small>
			</MkA>
			<MkA v-for="tag in topics" :key="'tag-' + tag" :to="topicPath(tag)">
				<i class="ti ti-hash" aria-hidden="true"></i><strong class="_nowrap">{{ tag }}</strong><small>{{ i18n.ts._community.topic }}</small>
			</MkA>
			<MkA v-for="user in users" :key="user.id" :to="userPage(user)">
				<MkAvatar :user="user" :link="false" :class="$style.avatar"/>
				<strong class="_nowrap"><MkUserName :user="user"/></strong><small class="_nowrap"><MkAcct :user="user"/></small>
			</MkA>
		</section>
		<template v-if="!typing && !query">
			<section v-if="$i" class="_panel _gaps_s" :class="$style.panel">
				<div :class="$style.row">
					<strong :class="$style.grow"><i class="ti ti-history" aria-hidden="true"></i> {{ labels.recent }}</strong>
					<button v-if="items.length || failed" class="_textButton" @click="clear(labels.clearSearches)">{{ i18n.ts.clear }}</button>
				</div>
				<div v-if="enabled && !failed && items.length" :class="$style.chips">
					<span v-for="item in expanded ? items : items.slice(0, 6)" :key="item.value" :class="$style.row">
						<button class="_button _nowrap" @click="submit(item.value)">{{ item.value }}</button>
						<button class="_button" :aria-label="i18n.ts.remove + ' ' + item.value" @click="remove(item.value)"><i class="ti ti-x" aria-hidden="true"></i></button>
					</span>
				</div>
				<button v-if="enabled && !failed && items.length > 6" class="_textButton" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? i18n.ts.showLess : i18n.ts.showMore }}</button>
				<MkSwitch :modelValue="enabled" :ariaLabel="labels.saveSearches" @update:modelValue="toggle">
					{{ labels.saveSearches }}
					<template #caption>{{ labels.recentHint }}</template>
				</MkSwitch>
			</section>
		</template>
		<template v-if="!query && !typing">
			<section class="_panel _gaps_s" :class="$style.panel">
				<div :class="$style.row">
					<strong :class="$style.grow"><i class="ti ti-flame" aria-hidden="true"></i> {{ labels.trending }}</strong>
					<button class="_button" :class="$style.refresh" :aria-label="i18n.ts.reload" :disabled="loading" @click="trends"><i class="ti ti-refresh" aria-hidden="true"></i></button>
				</div>
				<small v-if="$i && tags.length">{{ labels.basis }}</small>
				<MkLoading v-if="loading"/>
				<MkError v-else-if="error" @retry="trends"/>
				<div v-else-if="tags.length" :class="$style.ranks">
					<button v-for="(tag, index) in tags" :key="tag" class="_button" :aria-current="query === tag ? 'true' : undefined" @click="searchTrend(tag, $event)">
						<b>{{ index + 1 }}</b><span class="_nowrap">{{ tag }}</span>
						<small v-if="counts.has(tag)">{{ i18n.tsx._communitySearch.volume({ n: counts.get(tag)! }) }}</small>
						<i v-else class="ti ti-chevron-right" aria-hidden="true"></i>
					</button>
				</div>
				<MkResult v-else type="empty" emptyIcon="ti-hash" :text="i18n.ts._community.topicsEmpty"/>
			</section>
			<MkA v-if="usersSearchAvailable" to="/explore#users" class="_panel" :class="[$style.panel, $style.row]">
				<i class="ti ti-user-search" aria-hidden="true"></i><strong :class="$style.grow">{{ i18n.ts._community.explorePeople }}</strong><i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</template>
		<button v-if="instance.federation !== 'none' && (notesSearchAvailable || usersSearchAvailable)" class="_textButton" :class="$style.advanced" @click="emit('advanced', input)"><i class="ti ti-adjustments" aria-hidden="true"></i> {{ labels.advanced }}</button>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, nextTick, onActivated, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import * as os from '@/os.js';
import { instance } from '@/instance.js';
import { lang } from '@@/js/config.js';
import XResults from './search.results.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInput from '@/components/MkInput.vue';
import feed from './community-feed.module.scss';
import MkInfo from '@/components/MkInfo.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useCommunityHistory } from '@/composables/use-community-history.js';
import { mainRouter, useRouter } from '@/router.js';
import { randomId } from '@/utility/random-id.js';
import { hiddenTopics, useSearchSuggestions } from '@/composables/use-search-suggestions.js';
import XCover from './kuping-cover.vue';
import { catalogueName } from '@/utility/interest-directory.js';
import { userPage } from '@@/js/user.js';
import { matchingHistory, readSearch, saveSearch, takeSearch } from '@/utility/search-session.js';
import type { SearchFilter } from '@/utility/search-session.js';
import { normalizeQuery } from '@/utility/community-history.js';
import { topicBoards, topicNames, topicPath } from '@/utility/community-topics.js';
import { notesSearchAvailable, usersSearchAvailable } from '@/utility/check-permissions.js';
import { useTopicCovers } from '@/composables/use-topic-covers.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { fetchTopicTrends } from '@/utility/topic-trends.js';

const props = defineProps<{ initialQuery?: string }>();
const emit = defineEmits<{ advanced: [query: string] }>();
const labels = i18n.ts._communitySearch;
const covers = useTopicCovers();
const expanded = ref(false);
const counts = shallowRef(new Map<string, number>());
const field = useTemplateRef('field');

function clearInput() {
	input.value = '';
	field.value?.focus();
}

const tabs = computed(() => [
	{ key: 'all', title: labels.all },
	...notesSearchAvailable.value ? [{ key: 'notes', title: i18n.ts.notes }] : [],
	...usersSearchAvailable.value ? [{ key: 'users', title: i18n.ts.users }] : [],
	{ key: 'topics', title: i18n.ts._community.topic },
	{ key: 'works', title: i18n.ts._kuping.name },
]);
const searchScope = computed(() => new Intl.ListFormat(lang).format(tabs.value.slice(1).map(item => item.title)));
const { items, enabled, failed, refresh, add, remove, toggle, clear } = useCommunityHistory($i?.id, 'searches');
const router = useRouter();

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace('/explore');
}

function canSave() {
	return router === mainRouter && window.location.pathname === '/search' && !window.location.search;
}

function restore() {
	return canSave() && enabled.value && !failed.value ? readSearch($i?.id, items.value, tabs.value) : null;
}

const seed = normalizeQuery(props.initialQuery ?? '').slice(0, 100);
const initial = seed ? null : restore();
const tab = ref(initial?.tab ?? 'all');
const filter = ref<SearchFilter>(initial?.filter ?? 'latest');
const input = ref(seed || initial?.term || '');
const query = ref(input.value);
const options = useTemplateRef('options');
const author = shallowRef<entities.UserLite | null>(null);
const start = ref('');
const end = ref('');
const applied = shallowRef<{ label: string; params: { userId?: string; rangeStartAt?: number; rangeEndAt?: number } } | null>(null);
const canRefine = computed(() => instance.federation === 'none' && notesSearchAvailable.value && tab.value === 'notes' && !!query.value && !query.value.startsWith('#'));
const constraints = computed(() => canRefine.value ? applied.value?.params : undefined);

async function chooseAuthor() {
	const panel = options.value;
	const user = await os.selectUser({ includeSelf: true, localOnly: true });
	if (panel && options.value === panel && user.host == null) author.value = user;
}

function applyOptions() {
	if (!author.value && !start.value && !end.value) return resetOptions();
	applied.value = {
		label: [author.value && '@' + author.value.username, start.value && i18n.ts._search.postFrom + ' ' + start.value, end.value && i18n.ts._search.postTo + ' ' + end.value].filter(Boolean).join(' · '),
		params: {
			userId: author.value?.id,
			rangeStartAt: start.value ? new Date(start.value + 'T00:00:00').getTime() : undefined,
			rangeEndAt: end.value ? new Date(end.value + 'T23:59:59.999').getTime() : undefined,
		},
	};
	if (options.value) options.value.open = false;
}

function resetOptions() {
	applied.value = null;
	author.value = null;
	start.value = end.value = '';
	if (options.value) options.value.open = false;
}

watch(query, resetOptions);

const session = computed(() => {
	if (constraints.value || !canSave() || !enabled.value || failed.value || !query.value) return undefined;
	const id = items.value.find(item => item.value === query.value)?.id;
	return id ? [id, tab.value, filter.value].join(':') : undefined;
});

// Keep an unrecorded search only while this exact KeepAlive view survives.
// A plain /search in a new navigation must never pick up its input.
let visit: string | undefined;

function activateSearch() {
	if (!canSave()) return;
	if (visit && window.history.state?.searchVisit === visit && applied.value) return;
	refresh();
	const incoming = takeSearch(router.current);
	const keepSeed = !visit && seed;
	const saved = restore();
	if (visit && window.history.state?.searchVisit === visit && !window.history.state?.communitySearch) return;
	resetOptions();
	visit = randomId();
	try {
		window.history.replaceState({ ...window.history.state, searchVisit: visit }, '');
	} catch {
		// No persistent fallback when history is unavailable.
	}
	if (incoming) {
		tab.value = 'all';
		filter.value = 'latest';
		submit(incoming);
		saveSearch($i?.id, session.value);
		return;
	}
	if (keepSeed) return;
	input.value = query.value = saved?.term ?? '';
	tab.value = saved?.tab ?? 'all';
	filter.value = saved?.filter ?? 'latest';
}

onMounted(activateSearch);
onActivated(activateSearch);

watch(session, value => {
	if (canSave() && window.history.state?.searchVisit === visit && value !== window.history.state?.communitySearch?.session) {
		saveSearch($i?.id, value);
	}
});
const revision = ref(0);
const tags = ref<string[]>([]);
const loading = ref(false);
const error = ref(false);
const typing = computed(() => query.value ? '' : normalizeQuery(input.value));
const suggestions = computed(() => enabled.value && !failed.value && typing.value ? matchingHistory(items.value, typing.value) : []);
const { works, users, topics } = useSearchSuggestions(() => typing.value, () => tab.value, () => tags.value);

watch(tabs, available => {
	if (!available.some(item => item.key === tab.value)) tab.value = 'all';
});

watch(input, value => {
	if (value !== query.value) query.value = '';
});

function submit(value: string) {
	const term = normalizeQuery(value);
	if (!term) return;
	if (term.length > 100) {
		os.toast(i18n.ts.tooLong);
		return;
	}
	if (query.value !== term) filter.value = 'latest';
	field.value?.blur();
	input.value = query.value = term;
	revision.value++;
	add(term);
}

const tabBar = useTemplateRef('tabBar');

async function searchTrend(tag: string, event: MouseEvent) {
	filter.value = 'latest';
	tab.value = 'all';
	submit(tag);
	await nextTick();
	if (event.detail === 0) tabBar.value?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
}

async function trends() {
	loading.value = true;
	error.value = false;
	try {
		if ($i) {
			const rows = topicBoards(await misskeyApi('hashtags/discover', {}), hiddenTopics()).hot.filter(row => row.tag.length <= 100).slice(0, 10);
			counts.value = new Map(rows.map(row => [row.tag, row.posts]));
			tags.value = rows.map(row => row.tag);
		} else {
			tags.value = topicNames((await fetchTopicTrends()).map(item => item.tag)).filter(tag => tag.length <= 100).slice(0, 10);
		}
	} catch {
		error.value = true;
	} finally {
		loading.value = false;
	}
}

void trends();
</script>

<style lang="scss" module>
.row, .chips {
	display: flex;
	align-items: center;
	gap: 8px;
}

.grow {
	flex: 1;
	min-width: 0;
}

.header {
	max-width: var(--home-width, 740px);
	margin: 0 auto;
	background: var(--MI_THEME-panel);
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
}

.bar {
	--MI-formFieldBg: var(--MI_THEME-bg);
	--MI-formBorder: transparent;
	--MI-formHeight: 44px;
	--MI-formFontSize: 16px;
	--MI-controlRadius: 99px;
	grid-template-columns: 51px minmax(0, 1fr) 58px;
	min-height: var(--community-header-height, 54px);

	.submit {
		font-size: 1rem;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
}

.clear {
	min-width: var(--MI-touchTarget);
	flex: none;
	pointer-events: auto;
	height: 44px;
	width: 44px;
	margin-right: -10px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
}

.bar input::-webkit-search-cancel-button { appearance: none; }

.options {
	padding: 0 16px;
	summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		list-style: none;
		&::-webkit-details-marker { display: none; }
		gap: 8px;
		cursor: pointer;
		span { color: var(--MI_THEME-accent); font-size: .9em; }
		i:last-child { margin-inline-start: auto; }
	}
	&[open] summary i:last-child { transform: rotate(180deg); }
	button { min-height: 44px; }
	.row { justify-content: space-between; }
}

.dates {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr));
	gap: 8px;
	input {
		display: block;
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		min-height: 44px;
		border-radius: 10px;
		border: 1px solid var(--MI_THEME-divider);
		background: var(--MI_THEME-bg);
		color: var(--MI_THEME-fg);
		font: inherit;
		padding: 0 8px;
	}
}

.advanced {
	align-self: center;
	min-height: 44px;
}

@media (max-width: 600px) {
	.header, .tabs { border-radius: 0; }
	.tabs {
		min-height: 46px;
		button {
			flex: 1 0 auto;
			padding-inline: 8px;

			&[aria-pressed=true]::after {
				width: 34px;
				margin: auto;
			}
		}
	}
}

.panel {
	padding: 12px 18px;
	box-shadow: var(--home-shadow);

	strong i { color: var(--MI_THEME-accent); margin-inline-end: 5px; font-size: 1.15em; }
	> .row { min-height: 44px; }
	> .row button { min-height: 44px; }
	.refresh { width: 44px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: 17px; }

	small {
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	}
}

.chips {
	flex-wrap: wrap;

	> * {
		border-radius: 18px;
		background: var(--MI_THEME-buttonBg);
		max-width: 100%;
		box-sizing: border-box;
		padding: 8px 12px;
	}

	> span {
		padding: 0 6px 0 12px;
		gap: 0;

		button { min-height: 44px; }

		button:last-child {
			min-width: 44px;
			padding: 10px;
		}
	}
}

.matches {
	button { width: 100%; text-align: start; box-sizing: border-box; }
	a, button {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 5px 8px;
		border-radius: 10px;
		&:hover, &:focus-visible { background: var(--MI_THEME-buttonHoverBg); }
	}
	strong { flex: 1; min-width: 0; }
	small { max-width: 52%; }
	i, .avatar, .poster { flex: none; width: 34px; }
	i { color: var(--MI_THEME-accent); font-size: 22px; text-align: center; }
	.avatar { height: 34px; }
}

.ranks {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	column-gap: 24px;
	button {
		display: flex;
		align-items: center;
		min-height: 47px;
		gap: 8px;
		text-align: start;
		border-radius: 10px;
		&:hover { background: var(--MI_THEME-bg); }
		b { flex: none; width: 24px; text-align: center; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
		&:nth-child(-n+3) b { color: var(--MI_THEME-accent); }
		span { flex: 1; min-width: 0; }
		small { flex: none; }
	}
	@media (max-width: 620px) { grid-template-columns: minmax(0, 1fr); }
}
</style>
