<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="_gaps" :class="$style.results" :aria-label="labels.results">
	<div v-if="tab === 'notes' && !topicFeed" class="_gaps_s">
		<div :class="$style.filters">
			<button v-for="item in filters" :key="item.key" class="_button" :aria-pressed="filter === item.key" @click="emit('filter', item.key)">{{ item.title }}</button>
		</div>
		<small v-if="filter === 'popular'">{{ labels.filterHint }}</small>
	</div>
	<MkLoading v-if="pending && !sections.length"/>
	<MkError v-else-if="!sections.length && failures.length" @retry="retryFailures"/>
	<MkResult v-else-if="!sections.length" type="empty" :emptyIcon="topicFeed ? 'ti-messages' : 'ti-search'" :text="topicFeed ? i18n.ts.noNotes : labels.empty">
		<MkA v-if="mixed && !topicFeed" class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkButton v-if="!topicFeed && tab === 'notes' && filter !== 'latest'" rounded :class="$style.retry" @click="emit('filter', 'latest')">{{ i18n.ts._viewFeedback.fresh }}</MkButton>
		<button v-if="!mixed && !topicFeed" class="_textButton" @click="emit('select', 'all')">{{ labels.moreScope }}</button>
	</MkResult>
	<div v-if="mixed && sections.length && failures.length" role="status" :class="$style.partial">
		{{ i18n.ts._viewFeedback.partial }}
		<button type="button" class="_textButton" @click="retryFailures">{{ i18n.ts.retry }}</button>
	</div>
	<section v-for="section in sections" :key="section.key" class="_gaps_s" :class="section.key === 'topics' || section.key === 'users' || section.key === 'works' ? ['_panel', $style.panel] : $style.list">
		<div v-if="mixed" :class="$style.row">
			<strong><i class="ti" :class="section.icon" aria-hidden="true"></i>{{ section.key === 'notes' ? i18n.ts._communityLayout.relatedPosts : section.title }}</strong>
			<button v-if="section.more" class="_textButton" @click="emit('select', section.key)">{{ labels.seeAll }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
		</div>
		<template v-if="section.key === 'topics'">
			<MkInfo v-if="failed" warn>{{ i18n.ts._community.topicSyncError }} <button class="_textButton" @click="refresh">{{ i18n.ts.retry }}</button></MkInfo>
			<div v-for="tag in topicNames(tags.items)" :key="tag" :data-scroll-anchor="`topic-${tag}`" :class="$style.item">
				<MkA :class="$style.topic" :to="topicPath(tag)">
					<img v-if="covers?.get(tag)?.image" :src="covers.get(tag)?.image ?? undefined" :class="feed.cover" alt="" referrerpolicy="no-referrer"/>
					<i v-else class="ti ti-hash" :class="feed.cover" aria-hidden="true"></i>
					<span class="_nowrap">
						<strong>{{ tag }}</strong>
						<small v-if="covers?.get(tag)">{{ covers.get(tag)?.label }}</small>
					</span>
				</MkA>
				<button v-if="$i" class="_button" :class="feed.pill" :aria-pressed="topics.includes(tag)" :disabled="saving || loading || failed" :aria-label="(topics.includes(tag) ? i18n.ts._community.stopFollowingTopic : i18n.ts._community.followTopic) + ' #' + tag" @click="toggle(tag)">
					<i v-if="!topics.includes(tag)" class="ti ti-plus" aria-hidden="true"></i>
					{{ topics.includes(tag) ? i18n.ts._community.followingTopic : i18n.ts._community.subscriptions }}
				</button>
			</div>
		</template>
		<template v-else-if="section.key === 'users'">
			<div v-for="user in users.items" :key="user.id" :data-scroll-anchor="user.id" :class="$style.item">
				<MkAvatar :user="user" :class="$style.avatar"/>
				<MkA :to="userPage(user)" :class="$style.name">
					<div class="_nowrap"><MkUserName :user="user"/></div>
					<small class="_nowrap"><MkAcct :user="user"/></small>
					<small v-if="'description' in user && user.description && !mixed" class="_nowrap">{{ user.description }}</small>
				</MkA>
				<MkFollowButton v-if="$i && user.id !== $i.id && 'isLocked' in user && !user.isBlocking && !user.isBlocked" :user="user" suggested full relation/>
			</div>
		</template>
		<template v-else-if="section.key === 'notes'">
			<MkNote v-for="note in notes.items" :key="note.id" :homeCard="communityHome" :data-scroll-anchor="note.id" class="_panel" :note="note" withHardMute/>
		</template>
		<template v-else-if="section.key === 'works'">
			<div v-for="work in works.items" :key="work.id" :data-scroll-anchor="work.id" :class="$style.item">
				<MkA :to="'/works/' + work.id" :class="[$style.topic, $style.work]">
					<XCover :work="work" :class="$style.poster"/>
					<span class="_nowrap">
						<strong class="_nowrap" :title="work.title">{{ work.title }}</strong>
						<small>{{ [catalogueName(work.category, work.categoryName, work.parent), work.year || ''].filter(Boolean).join(' · ') }}</small>
						<small v-if="work.count"><b>★</b> {{ work.average.toFixed(1) }}</small>
					</span>
				</MkA>
				<MkA v-if="work.tag && (!mixed || !tags.items.includes(work.tag))" :to="topicPath(work.tag)" :class="$style.discuss">{{ i18n.ts._kuping.discussion }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			</div>
		</template>
		<MkError v-if="section.error" @retry="section.load"/>
		<MkButton v-else-if="!mixed && section.more" rounded center :disabled="section.busy" @click="section.load">{{ section.key !== 'notes' ? i18n.ts.loadMore : labels.morePosts }}</MkButton>
	</section>
</div>
</template>

<script lang="ts" setup>
import feed from './community-feed.module.scss';
import type { TopicCover } from '@/composables/use-topic-covers.js';
import { computed, inject, ref, shallowReactive, useTemplateRef } from 'vue';
import type { entities } from 'misskey-js';
import type { SearchFilter } from '@/utility/search-session.js';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import { userPage } from '@@/js/user.js';
import XCover from './kuping-cover.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkNote from '@/components/MkNote.vue';
import { catalogueName } from '@/utility/interest-directory.js';
import MkFollowButton from '@/components/MkFollowButton.vue';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { searchTerms } from '@/utility/search-session.js';
import { topicNames, topicQuery, topicPath } from '@/utility/community-topics.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';

// The parent keys each search by term and tab so delayed responses stay in their original page.
const communityHome = inject('communityHome', ref(false));
const props = defineProps<{ constraints?: { userId?: string; rangeStartAt?: number; rangeEndAt?: number }; covers?: Map<string, TopicCover>; topicFeed?: boolean; topicTags?: string[]; query: string; tab: string; filter: SearchFilter; session?: string; tabs: { key: string; title: string }[] }>();
const emit = defineEmits<{ select: [tab: string]; filter: [filter: SearchFilter] }>();
const labels = i18n.ts._communitySearch;
const mixed = props.tab === 'all';
const limit = mixed ? 3 : 15;
const { topics, failed, saving, loading, refresh, toggle } = useTopicSubscriptions(() => mixed || props.tab === 'topics');
const { tag, text: query, workQuery, handle: explicitUser, hashtag: explicitTopic } = searchTerms(props.query);
const filters = [
	{ key: 'latest', title: labels.latest },
	{ key: 'popular', title: labels.popular },
	{ key: 'media', title: labels.media },
	{ key: 'poll', title: i18n.ts.poll },
] as const;

function section<T extends string | { id: string }>(key: string, fetchPage: (offset: number, last?: T) => Promise<T[]>) {
	const icon = key === 'topics' ? 'ti-hash' : key === 'works' ? 'ti-star' : key === 'users' ? 'ti-users' : 'ti-notes';
	const title = props.tabs.find(t => t.key === key)?.title;
	let offset = 0;
	let cursor: T | undefined;
	const state = shallowReactive({
		key, title, icon, busy: false, error: false, more: false, items: [] as T[],
		async load() {
			if (state.busy) return;
			state.busy = true;
			state.error = false;
			try {
				const page = await fetchPage(offset, cursor);
				cursor = page.at(-1);
				offset += limit;
				// A user may match both their name and their profile.
				const unique = new Map([...state.items, ...page].map(item => [typeof item === 'string' ? item : item.id, item]));
				state.items = [...unique.values()].slice(0, mixed ? limit - 1 : undefined);
				state.more = mixed ? unique.size > state.items.length : page.length >= limit;
			} catch {
				state.error = true;
			} finally {
				state.busy = false;
			}
		},
	});
	const relevant = mixed ? !(explicitUser && (key === 'works' || key === 'topics')) && !(explicitTopic && key === 'users') : props.tab === key;
	if (query && title && relevant) void state.load();
	return state;
}

const users = section('users', offset => misskeyApi('users/search', {
	query, limit, offset, detail: true, origin: instance.federation === 'none' ? 'local' : 'combined',
}));
const tags = section('topics', async offset => {
	if (!tag) return [] as string[];
	if (!$i) return misskeyApi('hashtags/search', { query: tag, limit, offset });
	const rows = await misskeyApi('hashtags/discover', { query: tag, offset, limit });
	return rows.map(row => row.tag);
});
const notes = section<entities.Note>('notes', (_, last) => {
	const searchMode = mixed ? 'latest' : props.filter;
	const params = {
		limit, searchMode, untilId: last?.id,
		untilScore: searchMode === 'popular' ? last?.searchScore : undefined,
	};
	return props.query.startsWith('#') && tag
		? misskeyApi('notes/search-by-tag', props.topicTags ? { query: topicQuery(props.topicTags), ...params } : { tag, ...params })
		: misskeyApi('notes/search', {
			query, ...params, ...(mixed ? {} : props.constraints), host: instance.noteSearchableScope === 'local' || instance.federation === 'none' ? '.' : undefined,
		});
});
const works = section('works', offset => misskeyApi('works/search', { query: workQuery, limit, offset }));
const results = explicitUser ? [users, notes, tags, works] : explicitTopic ? [tags, works, notes, users] : [works, tags, users, notes];
const sections = computed(() => results.filter(s => s.items.length));
const failures = computed(() => results.filter(s => s.error));

function retryFailures() {
	for (const section of failures.value) void section.load();
}

const pending = computed(() => results.some(s => s.busy));

useReadingPosition(useTemplateRef('rootEl'), () => props.session, () => {
	const current = results.find(item => item.key === props.tab);
	if (current?.more && !current.busy && !current.error) return current.load();
	return undefined;
});
</script>

<style lang="scss" module>
.results, .list {
	display: flex;
	flex-direction: column;
	gap: var(--home-gap, 12px);
}

.panel {
	padding: 4px 16px 16px;
	&:not(:has(.row)) { padding-top: 16px; }
	box-shadow: var(--home-shadow);
	--MI-marginHalf: 0px;
}

.row {
	min-height: var(--MI-touchTarget);
	font-size: var(--MI-sectionTitle);
	button { font-size: .93rem; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
}

.list .row { margin: -6px 16px -10px; }
.row strong i { margin-inline-end: 7px; color: var(--MI_THEME-accent); }

.poster { flex: none; width: 60px; }
.work {
	min-width: 0;
	flex: 1;
	line-height: 1.6;
	small { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
	strong { display: block; }
	b { color: var(--MI_THEME-accent); }
}
.discuss {
	display: inline-flex;
	align-items: center;
	min-height: 44px;
	font-size: .9rem;
	color: var(--MI_THEME-accent);
}

.row, .item, .filters {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;

	button { flex: none; }
}

.row, .filters {
	button { min-height: 44px; }
}

.retry { margin: 0 auto; min-height: 44px; }

.partial {
	padding-inline: 12px;
	line-height: 1.6;

	button { min-height: 44px; padding-inline: 12px; }
}

.filters {
	flex-wrap: wrap;
	justify-content: flex-start;
	gap: 4px;

	button {
		padding: 0 10px;
		border-radius: 18px;
		background: var(--MI_THEME-buttonBg);

		&[aria-pressed=true] {
			color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
			background: var(--MI_THEME-primaryButton, var(--MI_THEME-accent));
		}
	}
}

.item {
	min-height: 47px;
	margin-top: 0 !important;
	& + & { padding-top: 12px; }
}

.topic {
	display: flex;
	justify-content: flex-start;
	align-items: center;
	gap: 12px;
	min-width: 0;
	font-size: 1.07rem;

	small {
		display: block;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		margin-top: 4px;
	}
}

.name {
	flex: 1;
	font-weight: 600;

	small {
		display: block;
		margin-top: 3px;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		font-weight: 400;
	}
	min-width: 0;
}

.avatar {
	width: 46px;
	height: 46px;
	flex: none;
}
</style>
