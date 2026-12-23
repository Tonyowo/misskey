<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel" :class="$style.panel">
	<header>
		<div v-if="$i" :class="$style.switches" role="group" :aria-label="topics.topic">
			<button v-for="option in options" :key="option.key" type="button" class="_button" :aria-pressed="mode === option.key" @click="mode = option.key; settings = false; browse = false">{{ option.key === 'personal' && !personal ? topics.recentTopics : option.label }}</button>
		</div>
		<strong v-else>{{ topics.recentTopics }}</strong>
		<button class="_button" :aria-expanded="settings" :aria-label="labels.topicPreferences" @click="settings = !settings; browse = false"><i class="ti ti-adjustments-horizontal" aria-hidden="true"></i></button>
		<button class="_button" :aria-expanded="browse" :aria-label="topics.topicsSearch" @click="browse = !browse; settings = false"><i :class="browse ? 'ti ti-x' : 'ti ti-list-search'" aria-hidden="true"></i></button>
	</header>
	<div v-if="settings" class="_gaps_s" :class="$style.preferences">
		<MkSwitch v-if="$i" :ariaLabel="labels.topicPersonal" :modelValue="personal" @update:modelValue="setPersonal">{{ labels.topicPersonal }}</MkSwitch>
		<small>{{ topics.boardHelp }} {{ topics.topicPersonalHint }} {{ labels.topicHelp }}</small>
		<div :class="$style.tags">
			<button v-for="tag in manageable" :key="tag" type="button" class="_button" :aria-label="(hidden.includes(tag) ? labels.topicRestore : labels.topicHide) + ' #' + tag" @click="toggleTag(tag)">
				#{{ tag }} <span v-if="hidden.includes(tag)">{{ labels.topicRestore }}</span> <i class="ti" :class="hidden.includes(tag) ? 'ti-rotate-2' : 'ti-x'" aria-hidden="true"></i>
			</button>
		</div>
	</div>
	<div v-else-if="!browse && mode !== 'personal' && ranked.length" :class="$style.ranking">
		<MkA v-for="(row, index) in ranked.slice(0, 6)" :key="row.tag" :to="topicPath(row.tag)">
			<b>{{ index + 1 }}</b>
			<span class="_nowrap">#{{ row.tag }}</span>
			<small v-if="mode === 'hot'">{{ i18n.tsx._community.weekActivity({ n: row.posts }) }}</small>
			<MkTime v-else :time="new Date(mode === 'fresh' ? row.created ?? row.latest : row.latest)"/>
		</MkA>
	</div>
	<div v-else-if="!browse && mode === 'personal' && suggestions.length" :class="$style.tags">
		<MkA v-for="tag in suggestions" :key="tag" :to="topicPath(tag)" class="_nowrap">#{{ tag }}</MkA>
	</div>
</section>
<slot v-if="browse"></slot>
<MkLoading v-else-if="pending"/>
<MkError v-else-if="failed" @retry="load"/>
<MkResult v-else-if="!posts.length" type="empty" :text="mode === 'personal' ? i18n.ts.noNotes : topics.boardEmpty">
	<button class="_textButton" @click="browse = true">{{ i18n.ts._community.findTopics }}</button>
</MkResult>
<template v-else>
	<MkNote v-for="post in posts.slice(0, count)" :key="post.id" :note="post" :data-scroll-anchor="post.id" :homeCard="communityHome" class="_panel" withHardMute/>
	<MkButton v-if="posts.length > count" full @click="count += 12">{{ i18n.ts.loadMore }}</MkButton>
</template>
</template>

<script lang="ts" setup>
import { computed, inject, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import MkNote from '@/components/MkNote.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { toast } from '@/os.js';
import { topicBoards, topicNames, topicPath, topicQuery } from '@/utility/community-topics.js';
import { useEventVisibility } from '@/composables/use-event-visibility.js';
import { discussionPicks, rankInterests } from '@/utility/discussion-picks.js';
import { viewedPosts } from '@/utility/community-history.js';
import { topicMix } from '@/utility/community-growth.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const props = defineProps<{ activity: entities.HashtagsDiscoverResponse; trends: string[]; preferred: string[]; searching: boolean; searchFailed: boolean }>();
const emit = defineEmits<{ retry: [] }>();
const communityHome = inject('communityHome', ref(false));
const labels = i18n.ts._communityGrowth;
const topics = i18n.ts._community;
const options = [
	{ key: 'personal', label: topics.boardForYou },
	{ key: 'hot', label: topics.boardHot },
	{ key: 'active', label: topics.boardActive },
	{ key: 'fresh', label: topics.boardNew },
] as const;
const mode = ref<typeof options[number]['key']>('personal');
const settings = ref(false);
const browse = ref(false);
const key = `topicPicks:${$i?.id ?? 'guest'}` as const;
const personal = ref(true);
const hidden = ref<string[]>([]);
try {
	const saved = miLocalStorage.getItemAsJson(key);
	personal.value = saved?.personal !== false;
	if (Array.isArray(saved?.hidden)) hidden.value = topicNames(saved.hidden);
} catch { /* Use the defaults if browser storage is unavailable. */ }

function save() {
	try {
		miLocalStorage.setItemAsJson(key, { personal: personal.value, hidden: hidden.value });
	} catch {
		toast(i18n.ts._communitySearch.storageError);
	}
}

function setPersonal(value: boolean) {
	personal.value = value;
	save();
}

function toggleTag(tag: string) {
	hidden.value = hidden.value.includes(tag) ? hidden.value.filter(t => t !== tag) : [...hidden.value, tag];
	save();
}

const allowed = useEventVisibility();
const boards = computed(() => topicBoards(props.activity, hidden.value));
const ranked = computed(() => mode.value === 'personal' ? boards.value.hot : boards.value[mode.value]);
const interests = computed(() => personal.value && mode.value === 'personal' ? topicNames([...props.preferred, ...boards.value.active.filter(row => row.participated).map(row => row.tag)]).filter(t => !hidden.value.includes(t)).slice(0, 100) : []);
const recent = computed(() => $i ? ranked.value.slice(0, 20).map(row => row.tag) : props.trends.filter(t => !hidden.value.includes(t)));
const manageable = computed(() => [...new Set([...hidden.value, ...interests.value, ...props.trends, ...posts.value.flatMap(n => n.tags ?? [])])]);
const posts = shallowRef<entities.Note[]>([]);
const suggestions = computed(() => {
	const related = posts.value.filter(n => n.tags?.some(t => interests.value.includes(t))).flatMap(n => n.tags ?? []);
	const adjacent = related.filter(tag => !interests.value.includes(tag));
	return topicNames([...adjacent, ...recent.value, ...interests.value]).filter(t => !hidden.value.includes(t)).slice(0, 8);
});
const count = ref(12);
const pending = ref(true);
const failed = ref(false);
let request: AbortController | undefined;

async function load() {
	request?.abort();
	if (props.searchFailed && !interests.value.length) {
		pending.value = true;
		emit('retry');
		return;
	}
	const controller = new AbortController();
	request = controller;
	pending.value = true;
	failed.value = false;
	const timer = window.setTimeout(() => controller.abort(), 15000);
	const fetchTags = (tags: string[]) => tags.length ? misskeyApi('notes/search-by-tag', {
		query: topicQuery(tags), limit: 30, discovery: true,
		...(mode.value !== 'personal' ? { sinceDate: Date.now() - 7 * 86400000 } : {}),
		...(mode.value === 'hot' ? { searchMode: 'popular' as const } : {}),
	}, undefined, controller.signal) : Promise.resolve([]);
	try {
		const [matches, trending] = await Promise.all([fetchTags(interests.value), fetchTags(recent.value)]);
		if (controller !== request) return;
		const mixed = topicMix(matches, trending, hidden.value).filter(allowed);
		const rankedPosts = personal.value && mode.value === 'personal' && $i
			? rankInterests(mixed.filter(post => post.userId !== $i?.id), props.preferred, interests.value)
			: mixed;
		posts.value = mode.value === 'personal' ? discussionPicks(rankedPosts, {
			limit: mixed.length, hidden: hidden.value, viewed: viewedPosts(personal.value ? $i?.id : undefined),
		}) : mixed;
		count.value = 12;
	} catch {
		if (controller === request) failed.value = true;
	} finally {
		window.clearTimeout(timer);
		if (controller === request) pending.value = false;
	}
}

watch(() => JSON.stringify([mode.value, personal.value, interests.value, recent.value, hidden.value, props.searching, props.searchFailed]), () => {
	if (props.searching) return;
	if (props.searchFailed && !interests.value.length) {
		pending.value = false;
		failed.value = true;
		return;
	}
	void load();
}, { immediate: true });
onUnmounted(() => request?.abort());
</script>

<style lang="scss" module>
.panel {
	padding: 4px 16px 14px;
	box-shadow: var(--home-shadow);

	header {
		display: flex;
		align-items: center;
		gap: 8px;
		strong { flex: 1; }
		button { min-height: 44px; min-width: 40px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
		button:hover, button[aria-expanded=true] { color: var(--MI_THEME-accent); }
	}
}

.switches {
	display: flex;
	flex: 1;
	min-width: 0;
	overflow-x: auto;
	scrollbar-width: none;
	button {
		flex: none;
		padding-inline: 9px;
		font-size: .92em;
		&[aria-pressed=true] { font-weight: 600; color: var(--MI_THEME-accent); }
	}
}
.ranking {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	column-gap: 24px;
	a { display: flex; align-items: center; gap: 10px; min-height: 40px; }
	b { color: var(--MI_THEME-accent); font-size: .9em; }
	span { flex: 1; min-width: 0; }
	small, time { color: var(--MI_THEME-fgTransparentWeak); font-size: .82em; }
}
@media (max-width: 600px) {
	.panel {
		padding-inline: 10px;
		header { gap: 0; > button { min-width: 32px; } }
	}
	.switches button { padding-inline: 6px; }
	.ranking { grid-template-columns: minmax(0, 1fr); padding-inline: 6px; }
}

.tags {
	display: flex;
	gap: 8px;
	overflow-x: auto;
	scrollbar-width: none;

	a, button {
		flex: none;
		max-width: 85%;
		border-radius: 20px;
		padding: 0 13px;
		line-height: 36px;
		font-size: .95em;
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
		&:hover { text-decoration: none; background: var(--MI_THEME-buttonHoverBg); }
	}
}

.preferences .tags {
	flex-wrap: wrap;
	max-height: 28dvh;
	button { overflow-wrap: anywhere; }
}
</style>
