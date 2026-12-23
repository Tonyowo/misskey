<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="[feed.bar, role && $style.roleHeader]">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ role ? kp.characterTopic : episode ? i18n.ts._watchlist.discuss : match?.character ? hub.character : labels.topicTitle }}</strong>
			<div v-if="role && origin">
				<button class="_button" :aria-label="i18n.ts.share" @click="shareUrl(url + '/works/' + origin.id + '/characters/' + role.id)"><i class="ti ti-share" aria-hidden="true"></i></button>
				<MkA to="/search" :aria-label="i18n.ts.search"><i class="ti ti-search" aria-hidden="true"></i></MkA>
			</div>
			<button v-else class="_button" :aria-label="i18n.ts.share" @click="shareUrl(url + topicPath(tag))"><i class="ti ti-share" aria-hidden="true"></i></button>
		</div>
	</template>
	<div :class="feed.feed">
		<section v-if="tagName" class="_panel" :class="$style.panel">
			<div :class="[$style.heading, role && $style.character]">
				<XFace v-if="role" :class="$style.portrait" :role="role" variant="portrait"/>
				<img v-else-if="overview?.cover && broken !== overview.cover" :class="feed.cover" :src="overview.cover" alt="" @error="broken = overview.cover"/>
				<MkA v-else-if="work?.cover" :to="'/works/' + work.id" :aria-label="work.title"><XCover :work="work" :class="$style.poster"/></MkA>
				<img v-else-if="image && broken !== image" :class="feed.cover" :src="image" alt="" referrerpolicy="no-referrer" @error="broken = image"/>
				<i v-else :class="[feed.cover, match ? categoryIcon(match.category.icon) : 'ti ti-hash']" aria-hidden="true"></i>
				<div :class="$style.name">
					<template v-if="role">
						<div :class="$style.roleHeading">
							<h2>{{ role.name }}</h2>
							<small :class="$style.lead">{{ role.main ? kp.leadRole : kp.otherRole }}</small>
						</div>
						<div v-if="role.original && role.original !== role.name" :class="$style.originalName">{{ role.original }}</div>
						<div v-if="role.actors.length" :class="$style.voices">
							<div :class="$style.voiceHeading">
								<span :class="$style.voiceLabel">{{ kp.voiceCast }}</span>
								<span v-if="role.actors.length > 1" :class="$style.voiceCount">{{ fmt.voiceActorCount({ count: role.actors.length }) }}</span>
							</div>
							<p v-if="role.actors.length > 1 && !role.actors.some(actor => isVerifiedVoiceEdition(actor))" :class="$style.voiceHint">
								{{ role.actors.some(actor => voiceEditionLabels(actor, kp, 'full').length) ? kp.voiceTypeHint : kp.voiceVersionUnknown }}
							</p>
							<div :class="$style.voiceList">
								<template v-for="actor in role.actors" :key="actor.id">
									<MkA v-if="origin" :to="'/works/' + origin.id + '/people/bgm-' + actor.id" :class="$style.voiceActor">
										<XFace :role="actor" :class="$style.voiceFace"/>
										<span :class="$style.voiceIdentity">
											<span :class="$style.voiceName">{{ actor.name }}</span>
											<small v-for="label in voiceEditionLabels(actor, kp, 'full')" :key="label" :class="[$style.voiceType, { [$style.verifiedVoice]: isVerifiedVoiceEdition(actor) }]">{{ label }}</small>
										</span>
									</MkA>
									<span v-else :class="$style.voiceActor">
										<XFace :role="actor" :class="$style.voiceFace"/>
										<span :class="$style.voiceIdentity">
											<span :class="$style.voiceName">{{ actor.name }}</span>
											<small v-for="label in voiceEditionLabels(actor, kp, 'full')" :key="label" :class="[$style.voiceType, { [$style.verifiedVoice]: isVerifiedVoiceEdition(actor) }]">{{ label }}</small>
										</span>
									</span>
								</template>
							</div>
							<XCreditSource :actors="role.actors"/>
						</div>
					</template>
					<template v-else>
						<h2># {{ episode ? part?.work : match?.character ?? tag }} <template v-if="episode">· {{ i18n.tsx._watchlist.episode({ n: episode }) }}</template></h2>
						<div v-if="overview" :class="$style.stats">
							<span>{{ i18n.tsx._community.publicPosts({ n: overview.posts }) }}</span>
							<span v-if="overview.posts">{{ i18n.tsx._community.weekActivity({ n: overview.weekPosts }) }}</span>
							<span v-if="overview.subscribers != null">{{ i18n.tsx._community.subscribers({ n: overview.subscribers }) }}</span>
						</div>
						<MkA v-if="work" :class="$style.workLink" :to="'/works/' + work.id">
							{{ [catalogueName(work.category, work.category), work.year || '', labels.topicWork].filter(Boolean).join(' · ') }} <i class="ti ti-chevron-right" aria-hidden="true"></i>
						</MkA>
						<MkA v-else-if="!prefer.s.devMode" :class="$style.more" to="/explore#topics">{{ labels.findTopics }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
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
			<p v-if="description" :class="[$style.intro, $style.summary]">{{ description }}</p>
			<MkA v-if="episode && match" :to="topicPath(match.tags[0])" class="_link"><i class="ti ti-hash" aria-hidden="true"></i> {{ match.work.tag }}</MkA>
			<XProgress v-if="match?.work.episodes && !match.character" :key="match.tags[0]" :tag="match.tags[0]" :total="match.work.episodes" :category="match.category.parent || match.category.id" :episode="episode"/>
			<div v-if="match && !episode && match.work.characters.length" :class="$style.roles">
				<MkA v-if="match.character" :to="topicPath(match.work.tag)"><i class="ti ti-hash" aria-hidden="true"></i> {{ match.work.tag }}</MkA>
				<strong v-else>{{ hub.character }}</strong>
				<MkA v-for="name in match.work.characters" :key="name" :to="topicPath(match.work.tag + '_' + name)" :aria-current="match.character === name ? 'page' : undefined">{{ name }}</MkA>
			</div>
			<div v-if="failed" class="_buttons" role="alert">
				{{ i18n.ts._community.topicSyncError }}
				<MkButton small rounded @click="refresh">{{ i18n.ts.retry }}</MkButton>
			</div>
			<div v-if="related.length" :class="$style.related">
				<MkA v-for="item in related" :key="item" class="_nowrap" :to="topicPath(item)">#{{ item }}</MkA>
			</div>
			<div v-if="!role && $i" :class="$style.hint">
				<button v-if="iAmAdmin && overview" class="_textButton" :aria-expanded="managing" @click="managing = !managing"><i class="ti ti-settings-cog" aria-hidden="true"></i> {{ labels.govManage }}</button>
				<small v-if="match || work || episode"><i class="ti ti-eye-off" aria-hidden="true"></i> {{ i18n.ts._communitySeason.spoiler }}</small>
				<MkButton primary rounded @click="post"><i class="ti ti-pencil" aria-hidden="true"></i> {{ labels.topicPost }}</MkButton>
			</div>
		</section>
		<XManage v-if="managing && iAmAdmin && overview" :key="overview.canonical" :data="overview" @close="managing = false" @saved="changed"/>
		<section v-if="overview && (overview.pinned || overview.featured.length)" class="_panel" :class="$style.highlights">
			<MkA v-if="overview.pinned" :to="'/notes/' + overview.pinned.id">
				<strong><i class="ti ti-pin" aria-hidden="true"></i> {{ i18n.ts.pinned }}</strong>
				<span class="_nowrap">{{ overview.pinned.text?.replace(/\s+/g, ' ') || overview.pinned.user.name || overview.pinned.user.username }}</span>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
			<MkA v-for="item in overview.featured.slice(0, expanded ? 12 : 2)" :key="item.id" :to="'/notes/' + item.id">
				<strong><i class="ti ti-rosette" aria-hidden="true"></i> {{ labels.govFeatured }}</strong>
				<span class="_nowrap">{{ item.text?.replace(/\s+/g, ' ') || item.user.name || item.user.username }}</span>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
			<button v-if="overview.featured.length > 2" class="_textButton" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? i18n.ts.showLess : i18n.ts.showMore }}</button>
		</section>
		<XCast v-if="origin && role" :work="origin" :current="role"/>
		<div :class="[feed.tabs, $style.filters, role && $style.roleTabs]" role="group" :aria-label="i18n.ts.filter">
			<button v-for="item in visibleFilters" :key="item.key" class="_button" :aria-pressed="filter === item.key" @click="filter = item.key">{{ item.label }}</button>
			<button v-if="extraFilters.length" class="_button" :aria-pressed="!!extraFilter" aria-haspopup="menu" @click="showFilters">
				{{ extraFilter?.label ?? i18n.ts.more }} <i class="ti ti-chevron-down" aria-hidden="true"></i>
			</button>
		</div>
		<XArt v-if="$i && filter === 'latest' && tagName && !episode && !role" :key="tagName" :topic="tagName" :notes="paginator.items.value" @all="filter = 'creations'"/>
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
		<MkNotesTimeline v-else :key="feedKey" :homeCard="communityHome" :dateSeparators="false" :paginator="paginator" :withControl="false">
			<template #empty>
				<MkResult type="empty" :text="filter === 'latest' && $i ? labels.topicStart : i18n.ts.noNotes">
					<button v-if="$i" class="_textButton" @click="post">{{ labels.topicPost }}</button>
				</MkResult>
			</template>
		</MkNotesTimeline>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { topicGallery } from './gallery/portfolio.js';
import XArt from './gallery/discovery.vue';
import { computed, defineAsyncComponent, inject, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import XFace from './kuping-face.vue';
import XCast from './kuping-cast.vue';
import XCover from './kuping-cover.vue';
import XCreditSource from './kuping-credit-source.vue';
import { isVerifiedVoiceEdition, voiceEditionLabels } from './kuping-voice.js';
import { instance } from '@/instance.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { catalogueName, categoryIcon, discussionWorks, findWork } from '@/utility/interest-directory.js';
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
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { $i, iAmAdmin } from '@/i.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { topicName, topicNames, topicPath, topicQuery } from '@/utility/community-topics.js';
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
const fmt = i18n.tsx._kuping;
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
const labels = i18n.ts._community;
const XManage = defineAsyncComponent(() => import('./tag.manage.vue'));
const managing = ref(false);
const expanded = ref(false);

function changed(target?: string) {
	managing.value = false;
	if (target) {
		void refresh();
		router.replace('/tags/:tag', { params: { tag: target } });
	} else {
		revision.value++;
	}
}

const overview = shallowRef<entities.HashtagsOverviewResponse>();
const revision = ref(0);
watch([tagName, followed, revision], async ([tag], _, onCleanup) => {
	if (!$i || !tag || props.role) return;
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	const result = await misskeyApi('hashtags/overview', { tag }, undefined, controller.signal).catch(() => undefined);
	if (controller.signal.aborted) return;
	if (result && result.canonical !== tag) {
		router.replace('/tags/:tag', { params: { tag: result.canonical } });
		return;
	}
	overview.value = result;
}, { immediate: true });
watch(tagName, () => { expanded.value = false; managing.value = false; overview.value = undefined; });
const work = computed(() => overview.value?.work);
const description = computed(() => overview.value?.description || work.value?.description || (!match.value?.character && !episode.value && (match.value?.work.description || cover.value?.description)));
const topicRail = inject('topicRail', ref(false));
const related = computed(() => {
	if (props.role || !tagName.value || episode.value || match.value?.character) return [];
	const category = match.value?.category ?? instance.interestCategories?.find(row => topicNames([row.name, ...row.topics]).includes(tagName.value!));
	if (!category) return [];
	const posters = topicRail.value && router === mainRouter ? discussionWorks(instance.interestCategories ?? [], [tagName.value]) : [];
	return topicNames([category.name, ...category.topics, ...(category.works ?? []).map(item => item.tag)])
		.filter(item => item !== tagName.value && !posters.some(work => topicName(work.tag) === item)).slice(0, 4);
});
const image = computed(() => cover.value?.image || match.value?.work.cover || match.value?.category.cover);
const broken = ref<string>();
const router = useRouter();
const XResults = defineAsyncComponent(() => import('./search.results.vue'));
const filters = [
	{ key: 'latest', label: i18n.ts._communitySearch.latest },
	{ key: 'popular', label: i18n.ts._communitySearch.popular },
	{ key: 'mine', label: labels.topicMine },
	{ key: 'media', label: labels.topicPictures },
	{ key: 'creations', label: i18n.ts._portfolio.creations },
	{ key: 'polls', label: i18n.ts.poll },
	{ key: 'fans', label: hub.fans },
] as const;
const visibleFilters = computed(() => props.role ? [filters[1], filters[0], filters[3]] : [filters[0], filters[1], filters[3], ...($i ? [filters[2]] : [])]);
const extraFilters = computed(() => props.role ? [] : filters.slice(4).filter(item => (item.key !== 'fans' || $i) && (item.key !== 'creations' || (tagName.value && !episode.value))));
const extraFilter = computed(() => extraFilters.value.find(item => item.key === filter.value));

function showFilters(ev: PointerEvent) {
	os.popupMenu(extraFilters.value.map(item => ({
		text: item.label,
		icon: item.key === 'fans' ? 'ti ti-users' : item.key === 'polls' ? 'ti ti-chart-bar' : 'ti ti-palette',
		action: () => { filter.value = item.key; },
	})), ev.currentTarget ?? ev.target);
}

const gallery = computed(() => new Paginator('gallery/posts', { limit: 12, params: topicGallery(tagName.value ?? props.tag) }));
const filter = ref<typeof filters[number]['key']>(props.role ? 'popular' : 'latest');
const feedKey = computed(() => JSON.stringify([filter.value, tags.value]));
const { people, busy, error, recommend } = useCreatorSuggestions(() => filter.value === 'fans' && tagName.value ? tags.value : null, true);

const paginator = computed(() => new Paginator('notes/search-by-tag', {
	limit: 15,
	params: {
		query: topicQuery(tags.value),
		...(filter.value === 'mine' ? { mine: true } : {}),
		...(filter.value === 'media' ? { searchMode: 'media' as const } : {}),
		...(filter.value === 'polls' ? { poll: true } : {}),
	},
}));

async function post() {
	if (!$i || !tagName.value) return;
	const parent = props.origin ? props.origin.tag : episode.value ? part.value?.work : match.value?.character ? match.value.tags[0] : undefined;
	await os.post(discussionPost(tagName.value, $i.id, parent, episode.value));
}

useGlobalEvent('notePosted', async note => {
	if (!note.tags?.some(tag => tags.value.includes(tag))) return;
	revision.value++;
	if (['latest', 'mine', 'media', 'polls'].includes(filter.value)) await paginator.value.reload();
});

useGlobalEvent('noteDeleted', id => {
	if (overview.value?.pinned?.id === id || overview.value?.featured.some(n => n.id === id) || paginator.value.items.value.some(item => item.id === id)) revision.value++;
});

useGlobalEvent('noteUpdated', note => {
	if (!paginator.value.items.value.some(item => item.id === note.id)) {
		if (overview.value?.pinned?.id === note.id || overview.value?.featured.some(n => n.id === note.id)) revision.value++;
		return;
	}
	if (!note.tags?.some(tag => tags.value.includes(tag))) paginator.value.removeItem(note.id);
	revision.value++;
});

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
.roleHeader.roleHeader {
	grid-template-columns: 88px minmax(0, 1fr) 88px;
	> button { width: 48px; }
	> div { display: flex; justify-content: end; }
	> div > * { display: grid; place-items: center; width: 44px; height: 44px; font-size: 18px; }
}
.character {
	display: grid;
	grid-template-columns: 112px minmax(0, 1fr) auto;
	align-items: start;
	gap: 14px;

	> button { align-self: start; }
}
.roleHeading { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.lead {
	display: inline-block;
	font-size: 12px;
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	border-radius: 12px;
	padding: 2px 9px;
	white-space: nowrap;
}
.originalName { margin-top: 3px; color: var(--MI_THEME-fgTransparentWeak); font-size: .9rem; }
.voices { margin-top: 10px; }
.voiceHeading { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 5px; }
.voiceLabel { color: var(--MI_THEME-fgTransparentWeak); font-size: .76rem; }
.voiceCount {
	padding: 1px 7px;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: .72rem;
	line-height: 1.45;
	white-space: nowrap;
}
.voiceHint { margin: 0 0 7px; color: var(--MI_THEME-fgTransparentWeak); font-size: .76rem; line-height: 1.55; }
.voiceList {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
	gap: 6px;
}
.voiceActor {
	display: grid;
	grid-template-columns: 28px minmax(0, 1fr);
	align-items: center;
	gap: 7px;
	min-width: 0;
	min-height: 34px;
	padding: 3px 7px 3px 3px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	font-size: .82rem;

	&:hover, &:focus-visible { border-color: var(--MI_THEME-accent); color: var(--MI_THEME-accent); }
}
.voiceIdentity {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 2px 5px;
	min-width: 0;
}
.voiceName { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.voiceType {
	flex: none;
	padding: 0 5px;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: .64rem;
	line-height: 1.55;
	white-space: nowrap;
}
.verifiedVoice {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
}
.voiceFace.voiceFace { width: 28px; height: 28px; font-size: 12px; box-shadow: none; }
.portrait.portrait { width: 112px; height: auto; aspect-ratio: 2 / 3; font-size: 36px; }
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
	.character {
		grid-template-columns: 92px minmax(0, 1fr);
		gap: 12px;

		> button { grid-column: 2; justify-self: start; }
	}
	.portrait.portrait { width: 92px; font-size: 30px; }
	.voiceList { grid-template-columns: 1fr; }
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

.poster { width: clamp(66px, 12vw, 86px); }
.stats, .workLink {
	display: flex;
	align-items: center;
	gap: 4px 10px;
	flex-wrap: wrap;
	margin-top: 7px;
	font-size: .9rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
}
.workLink {
	gap: 4px;
	color: var(--MI_THEME-accent);
	min-height: 28px;
}
.summary {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 3;
	overflow: hidden;
}
.related {
	display: flex;
	overflow-x: auto;
	scrollbar-width: none;
	margin-top: 12px;
	gap: 8px;
	a {
		flex: none;
		max-width: 85%;
		padding: 7px 11px;
		border-radius: 20px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-size: .9em;
	}
}
.highlights {
	padding: 4px 16px;
	> a { display: flex; align-items: center; gap: 12px; min-height: 44px; font-size: .93em; }
	> a + a { border-top: 1px solid var(--MI_THEME-divider); }
	strong { flex: none; color: var(--MI_THEME-accent); }
	span { min-width: 0; flex: 1; }
	> a > i { opacity: .6; }
}
.hint {
	flex-wrap: wrap;
	> small { min-width: 140px; }
	> button:first-child + small { order: -1; flex-basis: 100%; }
	margin-top: 14px;
	padding-top: 12px;
	border-top: 1px solid var(--MI_THEME-divider);
	display: flex;
	align-items: center;
	gap: 12px;
	justify-content: space-between;
	small { flex: 1; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); line-height: 1.6; }
	> button { flex: none; }
	> button:last-child { margin-left: auto; }
}
@media (max-width: 600px) {
	.heading:not(.character) { align-items: flex-start; gap: 10px; }
	.heading:not(.character) h2 { font-size: 1.16rem; }
	.stats, .workLink { font-size: .84rem; }
	.filters button { min-width: 42px; padding-inline: 9px; font-size: .96rem; }
}
</style>
