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
			<div :class="[feed.tabs, $style.tabs]">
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
			<button v-for="word in suggestions" :key="word" class="_button _nowrap" @click="submit(word)">{{ word }}</button>
		</div>
		<MkInfo v-if="failed" warn>{{ labels.storageError }}</MkInfo>
		<XResults v-if="query" :key="JSON.stringify([query, tab, filter, revision, tabs])" :covers="covers" :query="query" :tab="tab" :tabs="tabs" :filter="filter" :session="session" @filter="filter = $event" @select="tab = $event"/>
		<template v-else>
			<section v-if="$i" class="_panel _gaps_s" :class="$style.panel">
				<div :class="$style.row">
					<strong :class="$style.grow">{{ labels.recent }}</strong>
					<button class="_textButton" :disabled="!items.length && !failed" @click="clear(labels.clearSearches)">{{ i18n.ts.clear }}</button>
				</div>
				<div v-if="items.length" :class="$style.chips">
					<span v-for="item in items" :key="item.value" :class="$style.row">
						<button class="_button _nowrap" @click="submit(item.value)">{{ item.value }}</button>
						<button class="_button" :aria-label="i18n.ts.remove + ' ' + item.value" @click="remove(item.value)"><i class="ti ti-x" aria-hidden="true"></i></button>
					</span>
				</div>
				<label><input type="checkbox" :checked="enabled" @change="toggle"/> {{ labels.saveSearches }}</label>
				<small>{{ labels.recentHint }}</small>
			</section>
			<section class="_panel _gaps" :class="$style.panel">
				<strong><i class="ti ti-flame" aria-hidden="true"></i> {{ labels.trending }}</strong>
				<MkLoading v-if="loading"/>
				<MkError v-else-if="error" @retry="trends"/>
				<div v-else-if="tags.length" :class="$style.chips">
					<MkA v-for="tag in tags" :key="tag" class="_nowrap" :to="topicPath(tag)">#{{ tag }}</MkA>
				</div>
				<MkResult v-else type="empty" :text="i18n.ts._community.topicsEmpty"/>
			</section>
		</template>
		<button v-if="notesSearchAvailable || usersSearchAvailable" class="_textButton" :class="$style.advanced" @click="emit('advanced', input)"><i class="ti ti-adjustments" aria-hidden="true"></i> {{ labels.advanced }}</button>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onActivated, onMounted, ref, useTemplateRef, watch } from 'vue';
import { lang } from '@@/js/config.js';
import XResults from './search.results.vue';
import MkInput from '@/components/MkInput.vue';
import feed from './community-feed.module.scss';
import MkInfo from '@/components/MkInfo.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useCommunityHistory } from '@/composables/use-community-history.js';
import { mainRouter, useRouter } from '@/router.js';
import { randomId } from '@/utility/random-id.js';
import { readSearch, saveSearch } from '@/utility/search-session.js';
import type { SearchFilter } from '@/utility/search-session.js';
import { normalizeQuery } from '@/utility/community-history.js';
import { topicNames, topicPath } from '@/utility/community-topics.js';
import { notesSearchAvailable, usersSearchAvailable } from '@/utility/check-permissions.js';
import { useTopicCovers } from '@/composables/use-topic-covers.js';
import { fetchTopicTrends } from '@/utility/topic-trends.js';

const emit = defineEmits<{ advanced: [query: string] }>();
const labels = i18n.ts._communitySearch;
const covers = useTopicCovers();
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
	{ key: 'channels', title: i18n.ts.channel },
	...$i?.policies.chatAvailability === 'available' ? [{ key: 'groups', title: labels.groups }] : [],
]);
const searchScope = computed(() => new Intl.ListFormat(lang).format(tabs.value.slice(1).map(item => item.title)));
const { items, enabled, failed, add, remove, toggle, clear } = useCommunityHistory($i?.id, 'searches');
const router = useRouter();

function back() {
	if (input.value) {
		input.value = '';
		return;
	}
	if (router === mainRouter && window.history.length > 1) window.history.back();
	else router.push('/explore');
}

function canSave() {
	return router === mainRouter && window.location.pathname === '/search' && !window.location.search;
}

function restore() {
	return canSave() && enabled.value && !failed.value ? readSearch($i?.id, items.value, tabs.value) : null;
}

const initial = restore();
const tab = ref(initial?.tab ?? 'all');
const filter = ref<SearchFilter>(initial?.filter ?? 'latest');
const input = ref(initial?.term ?? '');
const query = ref(input.value);
const session = computed(() => {
	if (!canSave() || !enabled.value || failed.value || !query.value) return undefined;
	const id = items.value.find(item => item.value === query.value)?.id;
	return id ? [id, tab.value, filter.value].join(':') : undefined;
});

// Keep an unrecorded search only while this exact KeepAlive view survives.
// A plain /search in a new navigation must never pick up its input.
let visit: string | undefined;

function activateSearch() {
	if (!canSave()) return;
	const saved = restore();
	if (visit && window.history.state?.searchVisit === visit && !window.history.state?.communitySearch) return;
	visit = randomId();
	try {
		window.history.replaceState({ ...window.history.state, searchVisit: visit }, '');
	} catch {
		// No persistent fallback when history is unavailable.
	}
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
const suggestions = computed(() => {
	const term = normalizeQuery(input.value).toLowerCase();
	if (!term || term === query.value.toLowerCase()) return [];
	const words = [...items.value.map(item => item.value), ...tags.value.map(tag => '#' + tag)];
	return [...new Set(words.filter(word => word.toLowerCase().includes(term)))].slice(0, 5);
});

watch(tabs, available => {
	if (!available.some(item => item.key === tab.value)) tab.value = 'all';
});

watch(input, value => {
	if (value !== query.value) query.value = '';
});

function submit(value: string) {
	const term = normalizeQuery(value);
	if (!term) return;
	field.value?.blur();
	input.value = query.value = term;
	revision.value++;
	add(term);
}

async function trends() {
	loading.value = true;
	error.value = false;
	try {
		tags.value = topicNames((await fetchTopicTrends()).map(item => item.tag));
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
	--MI-formHeight: 40px;
	--MI-formFontSize: 16px;
	--MI-controlRadius: 99px;
	grid-template-columns: 51px minmax(0, 1fr) 58px;
	min-height: 55px;

	.submit {
		font-size: 1rem;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
}

.clear {
	pointer-events: auto;
	height: 40px;
	width: 40px;
	margin-right: -10px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
}

.bar input::-webkit-search-cancel-button { appearance: none; }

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
	padding: 16px;

	small {
		opacity: .75;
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

		button:last-child {
			padding: 10px;
		}
	}
}
</style>
