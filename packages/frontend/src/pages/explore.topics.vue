<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="styles.feed">
	<div v-if="failed" class="_panel" :class="$style.error" role="alert">
		{{ i18n.ts._community.topicSyncError }}
		<MkButton small rounded @click="refresh">{{ i18n.ts.retry }}</MkButton>
	</div>
	<template v-if="subscriptions">
		<section v-if="tracking.length || watchFailed" class="_panel" :class="$style.panel">
			<h2 :class="$style.title">{{ i18n.ts._watchlist.list }}</h2>
			<MkError v-if="watchFailed" @retry="refreshProgress"/>
			<div v-for="row in tracking" :key="row.tag" :class="$style.tracked">
				<MkA class="_nowrap" :to="topicPath(row.tag)">{{ row.title }}</MkA>
				<MkA v-if="!row.total" class="_link" :to="topicPath(episodeTag(row.tag, row.watched))">{{ i18n.tsx._watchlist.episode({ n: row.watched }) }}</MkA>
				<small v-else>{{ row.watched }} / {{ row.total }} · {{ row.total <= row.watched ? i18n.ts._watchlist.done : i18n.tsx._watchlist.left({ n: row.total - row.watched }) }}</small>
				<button v-if="!row.total" class="_textButton" :disabled="savingProgress || progressLoading || watchFailed" @click="stop(row.tag)">{{ i18n.ts._watchlist.stop }}</button>
			</div>
		</section>
		<MkLoading v-if="loading"/>
		<template v-else-if="!failed">
			<section v-if="topics.length" class="_panel" :class="$style.panel">
				<header :class="$style.manage">
					<h2 :class="$style.title">{{ i18n.ts._community.myTopics }} <small>{{ topics.length }}</small></h2>
					<button type="button" class="_textButton" :aria-expanded="managing" @click="managing = !managing">{{ managing ? i18n.ts.done : i18n.ts._community.topicManagement }}</button>
				</header>
				<template v-if="managing">
					<div v-for="tag in topics" :key="tag" :class="$style.row">
						<MkA class="_nowrap" :to="topicPath(tag)">#{{ discussionLabel(tag) }}</MkA>
						<button class="_button" :class="styles.pill" :aria-label="i18n.ts._community.stopFollowingTopic + ' #' + tag" :disabled="saving" @click="remove(tag)">{{ i18n.ts._community.stopFollowingTopic }}</button>
					</div>
				</template>
				<div v-else :class="$style.chips">
					<MkA v-for="tag in topics" :key="tag" :to="topicPath(tag)" class="_nowrap">#{{ discussionLabel(tag) }}</MkA>
					<button type="button" class="_button" @click="emit('browse')"><i class="ti ti-plus" aria-hidden="true"></i> {{ i18n.ts._community.findTopics }}</button>
				</div>
			</section>
			<MkResult v-else-if="!tracking.length" type="empty" :text="i18n.ts._community.topicsHint">
				<MkButton primary rounded @click="emit('browse')">{{ i18n.ts._community.findTopics }}</MkButton>
			</MkResult>
			<XUpdates v-if="$i && updateTags.length && !managing" :tags="updateTags" :displayed="displayed" @updates="discussionLinks = $event"/>
			<template v-if="feed && !managing">
				<h2 :class="$style.title">{{ i18n.ts._community.topicFeed }}</h2>
				<MkNotesTimeline :key="JSON.stringify(feedTags)" :homeCard="communityHome" :dateSeparators="false" :paginator="feed" :discussionLinks="discussionLinks"/>
			</template>
		</template>
	</template>
	<XPicks v-else-if="discover" :activity="activity" :trends="results" :searching="searching" :searchFailed="searchFailed" :preferred="[...topics, ...tracking.map(row => row.tag)]" @retry="search">
		<slot></slot>
	</XPicks>
	<template v-else>
		<MkInput v-model="input" type="search" :placeholder="i18n.ts._community.topicsSearch" :ariaLabel="i18n.ts._community.topicsSearch" large @enter="openTopic">
			<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
			<template v-if="term" #suffix>
				<button type="button" class="_button" :class="$style.open" :aria-label="i18n.ts.search" @click="openTopic"><i class="ti ti-arrow-right" aria-hidden="true"></i></button>
			</template>
		</MkInput>
		<section class="_panel" :class="$style.panel">
			<h2 :class="$style.title">{{ input.trim() ? i18n.ts.searchResult : i18n.ts._community.recentTopics }}</h2>
			<MkInfo v-if="input.trim() && !term" warn>{{ i18n.ts._community.invalidTopic }}</MkInfo>
			<template v-else>
				<div v-for="tag in results" :key="tag" :class="$style.row">
					<MkA :to="topicPath(tag)" :class="$style.name">
						<img v-if="covers.get(tag)?.image" :src="covers.get(tag)?.image ?? undefined" :class="styles.cover" alt="" referrerpolicy="no-referrer" loading="lazy"/>
						<i v-else class="ti ti-hash" aria-hidden="true"></i>
						<b class="_nowrap">{{ tag }}</b>
					</MkA>
					<button
						v-if="$i"
						type="button"
						class="_button"
						:class="$style.follow"
						:aria-label="(topics.includes(tag) ? i18n.ts._community.stopFollowingTopic : i18n.ts._community.followTopic) + ' #' + tag"
						:aria-pressed="topics.includes(tag)"
						:disabled="loading || saving || failed"
						@click="toggle(tag)"
					>
						<i :class="topics.includes(tag) ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i>
						{{ topics.includes(tag) ? i18n.ts._community.followingTopic : i18n.ts._community.subscriptions }}
					</button>
				</div>
				<MkLoading v-if="searching"/>
				<MkError v-else-if="searchFailed" @retry="search"/>
				<MkResult v-else-if="!results.length" type="empty" :text="i18n.ts._community.topicsEmpty"/>
			</template>
		</section>
	</template>
</div>
</template>

<script lang="ts" setup>
import { discussionLabel } from '@/utility/discussion-post.js';
import XPicks from './explore.picks.vue';
import XUpdates from './discussion-updates.vue';
import { episodeTag } from '@/utility/watchlist.js';
import styles from './community-feed.module.scss';
import { onActivated, computed, inject, onUnmounted, ref, shallowRef, watch } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import { useTopicCovers } from '@/composables/use-topic-covers.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { confirm } from '@/os.js';
import { saveProgress, savingProgress, progressLoading, watchlist, refreshProgress, watchFailed } from '@/composables/use-watchlist.js';
import { instance } from '@/instance.js';
import { workTags } from '@/utility/interest-directory.js';
import type { TopicActivity } from '@/utility/community-topics.js';
import { topicName, topicNames, topicPath, topicQuery } from '@/utility/community-topics.js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import { Paginator } from '@/utility/paginator.js';

const covers = useTopicCovers();
const communityHome = inject('communityHome', ref(false));
const props = defineProps<{ subscriptions: boolean; discover?: boolean; initialQuery?: string }>();
const emit = defineEmits<{ browse: [] }>();
const router = useRouter();
const { topics, loading, saving, failed, refresh, toggle } = useTopicSubscriptions();
const managing = ref(false);
watch(() => props.subscriptions, () => { managing.value = false; });

async function remove(tag: string) {
	const result = await confirm({ type: 'question', title: i18n.ts._community.topicRemove, text: '#' + tag, plainText: true, okText: i18n.ts._community.stopFollowingTopic });
	if (!result.canceled && topics.value.includes(tag)) await toggle(tag);
	if (!topics.value.length) managing.value = false;
}

const input = ref(props.initialQuery ?? '');
watch(() => props.initialQuery, value => { input.value = value ?? ''; });
const term = computed(() => topicName(input.value));
const searching = ref(false);
const searchFailed = ref(false);
const results = ref<string[]>([]);
const activity = ref<TopicActivity[]>([]);
const workIndex = computed(() => {
	const index = new Map<string, string[]>();
	for (const row of instance.interestCategories ?? []) {
		for (const work of row.works ?? []) {
			const tags = workTags(work);
			index.set(tags[0], tags);
		}
	}
	return index;
});
onActivated(() => { if (props.subscriptions || props.discover) refreshProgress(); });
watch(() => props.subscriptions || props.discover, enabled => { if (enabled) refreshProgress(); }, { immediate: true });
const knownWorks = computed(() => (instance.interestCategories ?? []).flatMap(row => (row.works ?? []).flatMap(work => {
	const tag = workTags(work)[0];
	const current = watchlist.value?.get(tag);
	return current && work.episodes ? [{ tag, title: work.title || work.tag, watched: current.watched, total: work.episodes }] : [];
})));
const tracking = computed(() => {
	const known = new Set(knownWorks.value.map(row => row.tag));
	return [...knownWorks.value, ...Array.from(watchlist.value ?? []).flatMap(([tag, progress]) =>
		known.has(tag) ? [] : [{ tag, watched: progress.watched, title: tag, total: 0 }])];
});
const feedTags = computed<string[]>(previous => {
	const next = [...new Set(topics.value.flatMap(tag => workIndex.value.get(tag) ?? [tag]))];
	return previous?.length === next.length && previous.every((tag, i) => tag === next[i]) ? previous : next;
});
const updateTags = computed(() => [...new Set([
	...topics.value,
	...tracking.value.flatMap(row => [
		row.tag, ...(row.watched ? [episodeTag(row.tag, row.watched)] : []),
		episodeTag(row.tag, row.watched + 1),
	]),
	...feedTags.value,
])].filter(tag => tag.length <= 128).slice(0, 100));
const feed = computed(() => feedTags.value.length ? new Paginator('notes/search-by-tag', {
	limit: 15,
	params: { query: topicQuery(feedTags.value) },
}) : null);

const discussionLinks = shallowRef(new Map<string, string>());
const displayed = computed(() => new Set(feed.value?.items.value.map(note => note.id) ?? []));
watch(() => JSON.stringify(updateTags.value), () => { discussionLinks.value = new Map(); });

let generation = 0;
let timer: number | undefined;

async function stop(tag: string) {
	if (!(await confirm({ type: 'warning', text: i18n.ts._watchlist.confirm })).canceled) await saveProgress(tag, null);
}

function openTopic() {
	if (term.value) router.push('/tags/:tag', { params: { tag: term.value } });
}

async function search() {
	const id = ++generation;
	const tag = term.value;
	searching.value = true;
	searchFailed.value = false;
	try {
		if ($i) {
			const rows = await misskeyApi('hashtags/discover', tag ? { query: tag } : {});
			if (generation !== id) return;
			activity.value = rows;
			const visible = tag || props.discover ? rows : [...rows].sort((a, b) => b.latest - a.latest).slice(0, 15);
			results.value = topicNames(visible.map(row => row.tag));
			return;
		}
		const items = tag
			? await misskeyApi('hashtags/search', { query: tag, limit: 15 })
			: (await misskeyApiGet('hashtags/trend')).map(item => item.tag);
		if (props.discover && !tag && !items.length) {
			const popular = await misskeyApi('hashtags/list', { sort: '+mentionedLocalUsers', limit: 12 });
			items.push(...popular.filter(t => t.mentionedLocalUsersCount > 0).map(t => t.tag));
		}
		if (generation === id) results.value = topicNames(items);
	} catch {
		if (generation === id) searchFailed.value = true;
	} finally {
		if (generation === id) searching.value = false;
	}
}

watch([input, () => props.subscriptions], () => {
	window.clearTimeout(timer);
	generation++;
	searchFailed.value = false;
	results.value = [];
	searching.value = false;
	if (props.subscriptions || (input.value.trim() && !term.value)) return;
	if (term.value) {
		searching.value = true;
		timer = window.setTimeout(search, 250);
	} else {
		void search();
	}
}, { immediate: true });

onUnmounted(() => {
	window.clearTimeout(timer);
	generation++;
});
</script>

<style lang="scss" module>
.manage {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 8px;
	button { min-height: 36px; }
}
.panel .manage h2 { margin: 0; }
.tracked {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	min-height: 46px;
	button { flex: none; min-height: 40px; }
	small { flex: none; color: var(--MI_THEME-accent); }
}

.open {
	pointer-events: auto;
	width: 44px;
	height: 44px;
}

.panel, .error {
	padding: 16px;
}

.title {
	font-size: 1em;
	margin: 0;
}

.panel h2 {
	margin-bottom: 12px;

	small {
		opacity: .7;
	}
}

.row, .error {
	display: flex;
	gap: 12px;
	align-items: center;
	justify-content: space-between;
}

.row {
	padding: 10px 0;

	& + & {
		border-top: 1px solid var(--MI_THEME-divider);
	}
}

.name {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
	flex: 1;
	min-height: 44px;

	i {
		border-radius: 12px;
		padding: 10px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
}

.follow {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	border-radius: 24px;
	padding: 10px 14px;
	font-size: .9em;

	&[aria-pressed=true] {
		background: var(--MI_THEME-buttonBg);
		color: var(--MI_THEME-fg);
	}
}

.chips {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	max-height: 145px;
	overflow: auto;

	a, button {
		border-radius: 22px;
		padding: 9px 12px;
		font-size: .92em;
		background: var(--MI_THEME-buttonBg);
	}

	button {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
}
</style>
