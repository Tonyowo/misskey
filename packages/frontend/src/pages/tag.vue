<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="[feed.bar, role && $style.roleHeader]">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ role ? kp.characterTopic : episode ? i18n.ts._watchlist.discuss : match ? match.character ? hub.character : hub.work : i18n.ts._community.topic }}</strong>
			<div v-if="role && origin">
				<button class="_button" :aria-label="i18n.ts.share" @click="shareUrl(url + '/works/' + origin.id + '/characters/' + role.id)"><i class="ti ti-share" aria-hidden="true"></i></button>
				<MkA to="/search" :aria-label="i18n.ts.search"><i class="ti ti-search" aria-hidden="true"></i></MkA>
			</div>
			<MkA v-else to="/search" :aria-label="i18n.ts.search"><i class="ti ti-search" aria-hidden="true"></i></MkA>
		</div>
	</template>
	<div :class="feed.feed">
		<section v-if="tagName" class="_panel" :class="$style.panel">
			<div :class="[$style.heading, role && $style.character]">
				<XFace v-if="role" :class="$style.portrait" :role="role"/>
				<img v-else-if="image && broken !== image" :class="feed.cover" :src="image" alt="" referrerpolicy="no-referrer" @error="broken = image"/>
				<i v-else :class="[feed.cover, match ? categoryIcon(match.category.icon) : 'ti ti-hash']" aria-hidden="true"></i>
				<div :class="$style.name">
					<template v-if="role">
						<h2>{{ role.name }}</h2>
						<div v-if="role.original !== role.name" :class="$style.more">{{ role.original }}</div>
						<div v-if="role.actors.length" :class="$style.more">{{ kp.voiceCast }} · <template v-for="(actor, index) in role.actors" :key="actor.id"><template v-if="index"> / </template><span :class="$style.actor">{{ actor.name }}</span></template></div>
						<small v-if="role.main" :class="$style.lead">{{ kp.leadRole }}</small>
					</template>
					<template v-else>
						<h2>{{ episode ? part?.work : match ? match.character ?? match.work.tag : '# ' + tag }} <template v-if="episode">· {{ i18n.tsx._watchlist.episode({ n: episode }) }}</template></h2>
						<MkA v-if="!prefer.s.devMode" :class="$style.more" :to="$i ? '/explore#subscriptions' : '/explore#topics'">{{ match?.category.name ?? cover?.label ?? i18n.ts._community.topic }} · {{ $i ? i18n.ts._community.myTopics : i18n.ts._community.findTopics }}</MkA>
						<button v-else class="_textButton" :class="$style.more" :aria-label="i18n.ts.more" @click="more">{{ match?.category.name ?? cover?.label ?? i18n.ts._community.topic }} <i class="ti ti-chevron-down" aria-hidden="true"></i></button>
					</template>
				</div>
				<button v-if="$i" type="button" class="_button" :class="feed.pill" :disabled="loading || saving || failed" :aria-pressed="followed" :aria-label="followed ? i18n.ts._community.stopFollowingTopic : i18n.ts._community.followTopic" @click="toggle(tagName)">
					<i :class="followed ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i>
					{{ followed ? i18n.ts._community.followingTopic : i18n.ts._community.subscriptions }}
				</button>
			</div>
			<template v-if="role && origin">
				<details v-if="role.summary" :class="$style.bio">
					<summary>{{ kp.castBio }}</summary>
					<p :class="$style.intro">{{ role.summary }}</p>
				</details>
				<MkA :to="'/works/' + origin.id" :class="$style.work">
					<XCover :work="origin"/>
					<span>{{ origin.title }}<small>{{ [kp.castFrom, origin.categoryName, origin.year || ''].filter(Boolean).join(' · ') }}</small></span>
					<i class="ti ti-chevron-right" aria-hidden="true"></i>
				</MkA>
				<details v-if="origin.relatedWorks.length" :class="$style.bio">
					<summary>{{ kp.castWorks }} ({{ origin.relatedWorks.length }})</summary>
					<MkA v-for="item in origin.relatedWorks" :key="item.id" :to="'/works/' + item.id" :class="$style.work">
						<XCover :work="item"/>
						<span>{{ item.title }}<small>{{ [item.categoryName, item.year || ''].filter(Boolean).join(' · ') }}</small></span>
						<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</MkA>
				</details>
				<div :class="$style.actions">
					<a :href="'https://bgm.tv/character/' + role.id" target="_blank" rel="noopener noreferrer" class="_link">Bangumi <i class="ti ti-external-link" aria-hidden="true"></i></a>
					<button v-if="$i" class="_textButton" @click="post"><i class="ti ti-pencil" aria-hidden="true"></i> {{ i18n.ts._community.topicPost }}</button>
				</div>
			</template>
			<p v-if="match && !match.character && !episode && match.work.description" :class="$style.intro">{{ match.work.description }}</p>
			<MkA v-if="episode && match" :to="topicPath(match.tags[0])" class="_link"><i class="ti ti-books" aria-hidden="true"></i> {{ match.work.tag }}</MkA>
			<XProgress v-if="match?.work.episodes && !match.character" :key="match.tags[0]" :tag="match.tags[0]" :total="match.work.episodes" :category="match.category.parent || match.category.id" :episode="episode"/>
			<div v-if="match && !episode && match.work.characters.length" :class="$style.roles">
				<MkA v-if="match.character" :to="topicPath(match.work.tag)"><i class="ti ti-books" aria-hidden="true"></i> {{ match.work.tag }}</MkA>
				<strong v-else>{{ hub.character }}</strong>
				<MkA v-for="name in match.work.characters" :key="name" :to="topicPath(match.work.tag + '_' + name)" :aria-current="match.character === name ? 'page' : undefined">{{ name }}</MkA>
			</div>
			<div v-if="failed" class="_buttons" role="alert">
				{{ i18n.ts._community.topicSyncError }}
				<MkButton small rounded @click="refresh">{{ i18n.ts.retry }}</MkButton>
			</div>
			<div v-if="!role" :class="$style.hint">
				<i class="ti ti-eye-off" aria-hidden="true"></i> {{ i18n.ts._communitySeason.spoiler }}
				<button v-if="$i" class="_textButton" :aria-label="i18n.ts._community.topicPost" :title="i18n.ts._community.topicPost" @click="post"><i class="ti ti-pencil" aria-hidden="true"></i></button>
			</div>
		</section>
		<XCast v-if="origin && role" :work="origin" :current="role"/>
		<div :class="[feed.tabs, $style.filters, role && $style.roleTabs]" role="group" :aria-label="i18n.ts.filter">
			<button v-for="item in visibleFilters" :key="item.key" class="_button" :aria-pressed="filter === item.key" @click="filter = item.key">{{ item.label }}</button>
		</div>
		<MkPagination v-if="filter === 'creations'" :key="feedKey" :paginator="gallery">
			<template #default="{ items }">
				<div :class="$style.gallery">
					<MkGalleryPostPreview v-for="item in items" :key="item.id" :post="item" compact/>
				</div>
			</template>
		</MkPagination>
		<section v-else-if="filter === 'fans'" class="_panel _gaps" :class="$style.panel">
			<small>{{ hub.why }}</small>
			<MkLoading v-if="busy"/>
			<MkError v-else-if="error" @retry="recommend"/>
			<div v-else-if="people.length">
				<MkCreatorRow v-for="item in people" :key="item.user.id + (item.note?.id ?? '')" :item="item"/>
			</div>
			<button v-else type="button" class="_textButton" @click="post">{{ hub.empty }}</button>
		</section>
		<XResults v-else-if="filter === 'popular' && tagName" :key="feedKey" :topicTags="tags" topicFeed :query="'#' + tagName" tab="notes" filter="popular" :tabs="[{ key: 'notes', title: i18n.ts.notes }]"/>
		<MkNotesTimeline v-else :key="feedKey" :homeCard="communityHome" :dateSeparators="false" :paginator="paginator" :withControl="false"/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, ref } from 'vue';
import type { entities } from 'misskey-js';
import XFace from './kuping-face.vue';
import XCast from './kuping-cast.vue';
import XCover from './kuping-cover.vue';
import { instance } from '@/instance.js';
import { categoryIcon, findWork } from '@/utility/interest-directory.js';
import MkPagination from '@/components/MkPagination.vue';
import MkGalleryPostPreview from '@/components/MkGalleryPostPreview.vue';
import MkCreatorRow from '@/components/MkCreatorRow.vue';
import { useCreatorSuggestions } from '@/composables/use-creator-suggestions.js';
import XProgress from './watch-progress.vue';
import { parseEpisode } from '@/utility/watchlist.js';
import feed from './community-feed.module.scss';
import { url } from '@@/js/config.js';
import { shareUrl } from '@/utility/share-url.js';
import { mainRouter, useRouter } from '@/router.js';
import { useTopicCovers } from '@/composables/use-topic-covers.js';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import MkButton from '@/components/MkButton.vue';
import { definePage } from '@/page.js';
import { discussionPost } from '@/utility/discussion-post.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { topicName, topicPath, topicQuery } from '@/utility/community-topics.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { genEmbedCode } from '@/utility/get-embed-code.js';
import { Paginator } from '@/utility/paginator.js';

const props = defineProps<{
	tag: string;
	origin?: entities.WorksShowResponse;
	role?: entities.WorksShowResponse['cast'][number];
}>();

const { topics, loading, saving, failed, refresh, toggle } = useTopicSubscriptions();
const tagName = computed(() => topicName(props.tag));
const followed = computed(() => tagName.value != null && topics.value.includes(tagName.value));
const communityHome = inject('communityHome', ref(false));
const covers = useTopicCovers();
const kp = i18n.ts._kuping;
const hub = i18n.ts._communityWorks;
const part = computed(() => props.role ? null : parseEpisode(tagName.value ?? ''));
const match = computed(() => {
	if (props.role) return;
	const rows = instance.interestCategories ?? [];
	if (part.value) {
		const parent = findWork(rows, part.value.work);
		if (parent && !parent.character && part.value.number <= (parent.work.episodes ?? 0)) return parent;
	}
	return findWork(rows, tagName.value);
});
const episode = computed(() => (!match.value || part.value?.work === match.value.tags[0]) ? part.value?.number : undefined);
const tags = computed<string[]>(previous => {
	const next = match.value && !episode.value && !match.value.character ? match.value.tags : [tagName.value ?? props.tag];
	return previous?.length === next.length && previous.every((tag, i) => tag === next[i]) ? previous : next;
});
const cover = computed(() => covers.value.get(match.value?.tags[0] ?? tagName.value ?? ''));
const image = computed(() => cover.value?.image || match.value?.category.cover);
const broken = ref<string>();
const router = useRouter();
const XResults = defineAsyncComponent(() => import('./search.results.vue'));
const filters = [
	{ key: 'latest', label: i18n.ts._communitySearch.latest },
	{ key: 'popular', label: i18n.ts._communitySearch.popular },
	{ key: 'media', label: i18n.ts._community.topicMedia },
	{ key: 'creations', label: i18n.ts._portfolio.creations },
	{ key: 'polls', label: i18n.ts.poll },
	{ key: 'fans', label: hub.fans },
] as const;
const visibleFilters = computed(() => props.role ? [filters[1], filters[0], filters[2]] : filters.filter(item => (item.key !== 'fans' || $i) && (item.key !== 'creations' || (match.value && !episode.value))));
const gallery = computed(() => new Paginator('gallery/posts', { limit: 12, params: { topic: tagName.value ?? props.tag } }));
const filter = ref<typeof filters[number]['key']>(props.role ? 'popular' : 'latest');
const feedKey = computed(() => JSON.stringify([filter.value, tags.value]));
const { people, busy, error, recommend } = useCreatorSuggestions(() => filter.value === 'fans' && tagName.value ? tags.value : null, true);

const paginator = computed(() => new Paginator('notes/search-by-tag', {
	limit: 15,
	params: {
		query: topicQuery(tags.value),
		...(filter.value === 'media' ? { searchMode: 'media' as const } : {}),
		...(filter.value === 'polls' ? { poll: true } : {}),
	},
}));

async function post() {
	if (!$i || !tagName.value) return;
	const parent = props.origin ? props.origin.tag : episode.value ? part.value?.work : match.value?.character ? match.value.tags[0] : undefined;
	await os.post(discussionPost(tagName.value, $i.id, parent, episode.value));
	if (['latest', 'media', 'polls'].includes(filter.value)) await paginator.value.reload();
}

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else if (props.origin) router.replace('/works/:workId', { params: { workId: props.origin.id } });
	else router.replace('/explore', { hash: 'topics' });
}

function more(ev: PointerEvent) {
	os.popupMenu([
		{ type: 'link', text: $i ? i18n.ts._community.myTopics : i18n.ts._community.findTopics, to: $i ? '/explore#subscriptions' : '/explore#topics' },
		{ text: i18n.ts.embed, icon: 'ti ti-code', action: () => genEmbedCode('tags', props.tag) },
	], ev.currentTarget ?? ev.target);
}

definePage(() => ({
	title: props.role?.name ?? props.tag,
	icon: 'ti ti-hash',
}));
</script>

<style lang="scss" module>
.actor { display: inline-block; max-width: 100%; }
.roleHeader.roleHeader {
	grid-template-columns: 88px minmax(0, 1fr) 88px;
	> button { width: 48px; }
	> div { display: flex; justify-content: end; }
	> div > * { display: grid; place-items: center; width: 44px; height: 44px; font-size: 18px; }
}
.character {
	.more { line-height: 1.6; min-height: auto; margin-top: 3px; }
	> button { flex-shrink: 0; }
}
.lead {
	display: inline-block;
	font-size: 12px;
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	border-radius: 12px;
	padding: 2px 9px;
	margin-top: 4px;
}
.portrait.portrait { width: 76px; height: 76px; }
.bio {
	margin-top: 10px;
	summary { cursor: pointer; color: var(--MI_THEME-accent); line-height: 40px; }
}
.actions {
	display: flex;
	justify-content: space-between;
	align-items: center;
	font-size: .92rem;
	margin-bottom: -8px;
	a, button { line-height: 40px; }
}
.work {
	display: grid;
	grid-template-columns: 46px minmax(0, 1fr) auto;
	gap: 12px;
	align-items: center;
	margin-top: 10px;
	border-top: solid 1px var(--MI_THEME-divider);
	padding-block: 12px 4px;
	overflow-wrap: anywhere;
	font-weight: 600;
	small { display: block; margin-top: 4px; font-weight: 400; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
}
.roleTabs button { flex: 0 0 auto; min-height: 44px; }
@media (max-width: 600px) {
	.portrait.portrait { width: 62px; height: 62px; }
	.roleTabs button { flex: 1; }
}
.filters button {
	padding-inline: clamp(6px, 2vw, 16px);
}

.gallery {
	display: grid;
	gap: 12px;
	grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
}

.intro {
	line-height: 1.7;
	overflow-wrap: anywhere;
}

.roles {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 10px;
	margin-top: 12px;
	font-size: .93rem;
	a {
		display: block;
		line-height: 1.6;
		padding: 8px 12px;
		border-radius: 18px;
		overflow-wrap: anywhere;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		&[aria-current=page] {
			box-shadow: inset 0 0 0 1px currentColor;
		}
	}
}

.panel {
	padding: 16px;
	box-shadow: var(--home-shadow);
}

.heading {
	display: flex;
	gap: 12px;
	align-items: center;
}

.name {
	overflow-wrap: anywhere;
	flex: 1;
	min-width: 0;

	h2 {
		font-size: 1.29rem;
		margin: 0;
		overflow-wrap: anywhere;
	}
}

.more {
	font-size: .86rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	min-height: 24px;
}

.hint {
	margin-top: 17px;
	border-radius: 8px;
	padding-inline: 10px 0;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: .86rem;
	display: flex;
	gap: 6px;
	align-items: center;
	min-height: 41px;

	button {
		margin-left: auto;
		flex: none;
		width: 44px;
		min-height: 41px;
		font-size: 16px;
	}
}
</style>
