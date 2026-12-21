<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.sidebar, { [$style.embedded]: embedded }]">
	<MkA v-if="!embedded && !searching" to="/search" :class="$style.search"><i class="ti ti-search" aria-hidden="true"></i>{{ i18n.ts._communityLayout.searchHint }}</MkA>
	<section v-if="reading && author" class="_panel" :class="$style.panel">
		<header><strong>{{ i18n.ts.author }}</strong></header>
		<div :class="$style.author">
			<MkA :to="userPage(author)">
				<MkAvatar :user="author" :class="$style.avatar" :link="false"/>
				<span class="_nowrap">
					<strong class="_nowrap"><MkUserName :user="author"/></strong>
					<MkAcct class="_nowrap" :user="author"/>
				</span>
			</MkA>
			<MkFollowButton v-if="author.id !== $i?.id && !author.isBlocking && !author.isBlocked" :user="author" suggested/>
		</div>
	</section>
	<section v-if="profile" class="_panel" :class="$style.panel">
		<header><i class="ti ti-user" aria-hidden="true"></i><strong class="_nowrap"><MkUserName :user="profile"/></strong></header>
		<MkA v-for="link in profileLinks" :key="link.key" :to="userPage(profile, link.key)" :class="$style.topic">
			<i class="ti" :class="link.icon" aria-hidden="true"></i><span>{{ link.label }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</section>
	<section v-if="postTags.length" class="_panel" :class="$style.panel">
		<header><i class="ti ti-hash" aria-hidden="true"></i><strong>{{ i18n.ts._community.topic }}</strong></header>
		<MkA v-for="tag in postTags" :key="tag" :class="$style.topic" :to="topicPath(tag)">
			<span class="_nowrap">#{{ tag }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</section>
	<section v-if="siblings.length" class="_panel" :class="$style.panel">
		<header><i class="ti ti-star" aria-hidden="true"></i><strong>{{ i18n.ts._community.workTopics }}</strong></header>
		<div :class="$style.posters">
			<MkA v-for="work in siblings" :key="work.tag" :to="topicPath(work.tag)" :title="work.title || work.tag">
				<XCover :work="{ cover: work.cover ?? '' }"/>
				<span class="_nowrap">{{ work.title || work.tag }}</span>
			</MkA>
		</div>
	</section>
	<section v-if="showTrends && trends.length" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-flame" aria-hidden="true"></i>
			<strong>{{ i18n.ts._communityContent.trending }}</strong>
			<MkA to="/explore#topics">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkA v-for="(stat, index) in trends" :key="stat.tag" :to="topicPath(stat.tag)" :class="$style.topic">
			<b v-if="hotPage">{{ index + 1 }}</b><i v-else class="ti ti-hash" aria-hidden="true"></i>
			<span class="_nowrap">{{ stat.tag }}</span>
			<small>{{ i18n.tsx._communitySearch.volume({ n: stat.posts }) }}</small>
		</MkA>
	</section>
	<MkA v-else-if="showTrends" class="_panel" :class="[$style.panel, $style.topic]" to="/explore#topics">
		<i class="ti ti-hash" aria-hidden="true"></i><span>{{ i18n.ts._community.findTopics }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
	</MkA>
	<XHotWorks v-if="hotPage && !embedded"/>
	<section v-if="(discovering || searching || ownProfile) && !embedded && subscriptions.length" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-hash" aria-hidden="true"></i>
			<strong>{{ i18n.ts._community.myTopics }}</strong>
			<MkA to="/explore#subscriptions">{{ i18n.ts.all }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkA v-for="tag in subscriptions" :key="tag" :to="topicPath(tag)" :class="$style.topic">
			<span class="_nowrap">#{{ tag }}</span>
		</MkA>
	</section>
	<section v-if="showPeople && (!tag || (!pending && authors.length))" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-users" aria-hidden="true"></i>
			<strong>{{ tag ? i18n.ts._communityWorks.fans : i18n.ts._communityGrowth.people }}</strong>
			<button v-if="authors.length > 3" class="_button" type="button" @click="nextBatch">{{ i18n.ts._communityGrowth.next }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
			<button v-else-if="embedded" class="_button" type="button" @click="emit('expand')">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
			<MkA v-else-if="!tag" to="/explore#users">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkLoading v-if="pending || loading"/>
		<button v-else-if="error" type="button" class="_textButton" @click="recommend">{{ i18n.ts.retry }}</button>
		<template v-else>
			<small v-if="embedded && !authors.length">{{ i18n.ts._communityGrowth.noPeople }}</small>
			<small v-else-if="embedded && topics.length && authors.length && !authors.some(item => item.tag)">{{ i18n.ts._communityGrowth.noMatches }}</small>
			<MkCreatorRow v-for="(item, index) in authors" v-show="index >= offset && index < offset + 3" :key="item.user.id + (item.note?.id ?? '')" :item="item" compact/>
			<div v-if="embedded" :class="$style.creatorLinks">
				<button type="button" class="_button" @click="emit('expand')"><i class="ti ti-adjustments-horizontal" aria-hidden="true"></i> {{ i18n.ts._communityGrowth.editInterests }}</button>
				<MkA to="/works/peers"><i class="ti ti-users" aria-hidden="true"></i> {{ i18n.ts._communityGrowth.reviewPeers }}</MkA>
			</div>
			<MkA v-else-if="!authors.length" to="/explore#users" class="_link">{{ i18n.ts._communityGrowth.start }}</MkA>
		</template>
	</section>
	<section v-if="discovering && roomsEnabled && rooms.length" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-messages" aria-hidden="true"></i>
			<strong>{{ i18n.ts._community.publicRooms }}</strong>
			<MkA to="/explore#groups">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkA v-for="room in rooms" :key="room.id" :to="'/chat/room/' + room.id" :class="$style.room">
			<img v-if="room.avatarUrl" :src="room.avatarUrl" alt="" loading="lazy" referrerpolicy="no-referrer"/>
			<i v-else class="ti ti-users-group" aria-hidden="true"></i>
			<span class="_nowrap"><strong>{{ room.name }}</strong><small>{{ i18n.tsx.nUsers({ n: room.memberCount }) }} · {{ roomStatus(room) }}</small></span>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</section>
	<footer v-if="!embedded" :class="$style.links">
		<MkA to="/about"><i class="ti ti-info-circle" aria-hidden="true"></i> {{ i18n.ts._communityLayout.about }}</MkA>
		<a v-if="source" :href="source" target="_blank" rel="noopener noreferrer"><i class="ti ti-code" aria-hidden="true"></i> {{ i18n.ts.sourceCode }}</a>
		<MkA to="/contact"><i class="ti ti-help-circle" aria-hidden="true"></i> {{ i18n.ts.help }}</MkA>
		<MkA to="/about-misskey">{{ i18n.ts._communityLayout.poweredBy }} Misskey</MkA>
	</footer>
</div>
</template>

<script lang="ts" setup>
import XHotWorks from '@/pages/explore.hot-works.vue';
import { computed, inject, ref, shallowRef, watch } from 'vue';
import { userPage } from '@@/js/user.js';
import { version } from '@@/js/config.js';
import type { entities } from 'misskey-js';
import type { Ref } from 'vue';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import MkFollowButton from '@/components/MkFollowButton.vue';
import { roomJoinBlock } from '@/pages/chat/room-join-cta.js';
import { i18n } from '@/i18n.js';
import MkCreatorRow from '@/components/MkCreatorRow.vue';
import { useCreatorSuggestions } from '@/composables/use-creator-suggestions.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import XCover from '@/pages/kuping-cover.vue';
import { discussionWorks } from '@/utility/interest-directory.js';
import { miLocalStorage } from '@/local-storage.js';
import { topicPath, topicBoards, topicNames, topicName } from '@/utility/community-topics.js';
import type { TopicActivity } from '@/utility/community-topics.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const emit = defineEmits<{ expand: [] }>();
const props = defineProps<{ embedded?: boolean; searching?: boolean; discovering?: boolean; roomsEnabled?: boolean }>();
const rooms = shallowRef<entities.ChatRoomsDiscoverResponse>([]);

function roomStatus(room: entities.ChatRoomsDiscoverResponse[number]) {
	const labels = i18n.ts._communityLayout;
	if (room.isJoined) return labels.joinedRoom;
	const blocked = roomJoinBlock(room);
	if (blocked) return blocked;
	if (room.invitationExists) return labels.inviteRoom;
	if (room.joinRequestExists) return labels.pendingRoom;
	return room.allowJoinRequest && room.joinPolicy !== 'invite_only' ? labels.requestRoom : i18n.ts._groupChat.closed;
}

const source = computed(() => instance.repositoryUrl || (instance.providesTarball ? '/tarball/misskey-' + version + '.tar.gz' : null));
const hotPage = inject('communityHotPage', ref(false));
const context = inject<Ref<{ userId: string; tags: string[] } | null> | null>('readingContext', null);
const readingNote = inject<Ref<boolean> | null>('readingNote', null);
const reading = computed(() => !props.embedded && !!readingNote?.value);
const currentTag = inject('sidebarTopic', ref(''));
const tag = computed(() => props.embedded ? null : topicName(currentTag.value));
const account = inject<Ref<entities.User | null | undefined>>('sidebarProfile', ref(undefined));
const profile = computed(() => props.embedded ? undefined : account.value);
const ownProfile = computed(() => !!profile.value && profile.value.id === $i?.id);
const profileLinks = computed(() => [
	{ key: 'about', label: i18n.ts._communityLayout.profile, icon: 'ti-info-circle' },
	{ key: 'activity', label: i18n.ts.activity, icon: 'ti-chart-line' },
	...profile.value?.host == null ? [{ key: 'achievements', label: i18n.ts._honors.short, icon: 'ti-medal' }] : [],
]);
const postTags = computed(() => reading.value ? topicNames(context?.value?.tags ?? []).slice(0, 5) : []);
const siblings = computed(() => discussionWorks(instance.interestCategories ?? [], tag.value ? [tag.value] : postTags.value));
const showTrends = computed(() => !props.discovering && !props.searching && !reading.value && profile.value === undefined);
const trends = shallowRef<TopicActivity[]>([]);
const offset = ref(0);

function nextBatch() {
	offset.value = offset.value + 3 >= authors.value.length ? 0 : offset.value + 3;
}

watch([showTrends, () => props.discovering && props.roomsEnabled, () => props.searching], async ([show, enabled, searching], _, onCleanup) => {
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	rooms.value = [];
	trends.value = [];
	if (searching) return;
	try {
		if (show && $i) {
			const rows = await misskeyApi('hashtags/discover', {}, undefined, controller.signal);
			if (controller.signal.aborted) return;
			const hidden = miLocalStorage.getItemAsJson(`topicPicks:${$i.id}`)?.hidden;
			trends.value = topicBoards(rows, Array.isArray(hidden) ? topicNames(hidden) : []).hot.slice(0, 5);
		} else if (enabled) {
			const result = await misskeyApi('chat/rooms/discover', { limit: 2, suggested: true }, undefined, controller.signal);
			if (!controller.signal.aborted) rooms.value = result;
		}
	} catch { /* Optional sidebar recommendations. */ }
}, { immediate: true });

const author = shallowRef<entities.UserDetailed | null>(null);

watch(() => reading.value && context?.value?.userId, async (userId, _, onCleanup) => {
	author.value = null;
	if (!userId) return;
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	const result = await misskeyApi('users/show', { userId }, undefined, controller.signal).catch(() => null);
	if (!controller.signal.aborted) author.value = result;
}, { immediate: true });

const { topics, loading } = useTopicSubscriptions();
const subscriptions = computed(() => topics.value.filter(t => t !== tag.value && !siblings.value.some(work => topicName(work.tag) === t)).slice(0, 4));
const showPeople = computed(() => props.embedded || (!props.searching && !reading.value && !hotPage.value && profile.value === undefined));
const { people: authors, busy: pending, error, recommend } = useCreatorSuggestions(() => {
	if (!showPeople.value) return null;
	if (tag.value) return [tag.value];
	return loading.value ? null : topics.value;
}, () => !!tag.value);
watch(authors, list => { if (offset.value >= list.length) offset.value = 0; });
</script>

<style lang="scss" module>
.posters {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 10px;
	span { display: block; margin-top: 6px; font-size: .9em; }
}

.creatorLinks {
	display: flex;
	align-items: center;
	justify-content: space-around;
	gap: 8px;
	margin-top: 8px;
	border-top: 1px solid var(--MI_THEME-divider);
	font-size: 13px;

	> * {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
	}

	i {
		color: var(--MI_THEME-accent);
	}
}

.sidebar {
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.search, .topic, .author, .author > a, .panel header {
	display: flex;
	align-items: center;
	gap: 8px;
}

.search {
	border-radius: 999px;
	padding-inline: 18px;
	min-height: 45px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	background: var(--MI_THEME-panel);
	font-size: .95rem;

	i { font-size: 16px; }
}

.panel {
	padding: 12px 20px 17px;
	box-shadow: var(--home-shadow);
	line-height: 1.5;

	&:has(.author) {
		padding-bottom: 9px;
	}

	header {
		min-height: 40px;
		margin-bottom: 3px;

		> i { font-size: 17px; }
	}

	header > i, .topic > i {
		color: var(--MI_THEME-brand, var(--MI_THEME-accent));
	}

	header strong {
		flex: 1;
		font-size: 1.1rem;
	}

	header a, header button, small {
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		font-size: .9rem;
	}

	header button:hover, header a:hover {
		color: var(--MI_THEME-accent);
	}
}

.topic {
	color: var(--home-ink);
	min-height: 40px;

	span { flex: 1; min-width: 0; }
	b { width: 16px; color: var(--MI_THEME-accent); }
	i { font-size: 14px; }
}

.author {
	min-height: 58px;

	> a {
		min-width: 0;
		flex: 1;
		font-size: .95rem;
		gap: 12px;
	}

	span > strong {
		display: block;
	}

	span > :last-child {
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		font-size: .9rem;
	}
}

.avatar {
	flex: none;
	width: 38px;
	height: 38px;
}

.links {
	display: flex;
	flex-wrap: wrap;
	padding-inline: 12px;
	line-height: 2;
	font-size: .86rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));

	a:last-child {
		flex-basis: 100%;
	}

	a:not(:last-child, :first-child)::before {
		content: '|';
		margin-inline: 9px;
	}
}

.room {
	display: grid;
	grid-template-columns: 40px minmax(0, 1fr) auto;
	align-items: center;
	gap: 12px;
	min-height: 60px;

	> img, > i:first-child {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 10px;
		object-fit: cover;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}

	small { display: block; }
}

.embedded {
	gap: var(--home-gap, 12px);
	.author, .room { min-height: 60px; }
	.room { grid-template-columns: 42px minmax(0, 1fr) auto; }
}
</style>
