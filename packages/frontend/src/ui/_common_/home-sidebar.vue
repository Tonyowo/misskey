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
			<MkFollowButton v-if="author.id !== $i?.id" :user="author" suggested/>
		</div>
	</section>
	<section v-if="!discovering && !searching" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-flame" aria-hidden="true"></i>
			<strong>{{ i18n.ts._communityContent.trending }}</strong>
			<MkA to="/explore#topics">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkA v-for="stat in trends" :key="stat.tag" :to="`/tags/${encodeURIComponent(stat.tag)}`" :class="$style.topic">
			<i class="ti ti-hash" aria-hidden="true"></i>
			<span class="_nowrap">{{ stat.tag }}</span>
			<small>{{ i18n.tsx.nUsersMentioned({ n: stat.usersCount }) }}</small>
		</MkA>
		<MkA v-if="!trends.length" to="/explore#topics" class="_link">{{ i18n.ts._community.findTopics }}</MkA>
	</section>
	<XHotWorks v-if="hotPage && !embedded"/>
	<section v-if="(discovering || searching) && !embedded && topics.length" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-hash" aria-hidden="true"></i>
			<strong>{{ i18n.ts._community.myTopics }}</strong>
			<MkA to="/explore#subscriptions">{{ i18n.ts.all }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkA v-for="tag in topics.slice(0, 4)" :key="tag" :to="topicPath(tag)" :class="$style.topic">
			<span class="_nowrap">#{{ tag }}</span>
		</MkA>
	</section>
	<section v-if="!reading && !searching" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-users" aria-hidden="true"></i>
			<strong>{{ i18n.ts._communityGrowth.people }}</strong>
			<button v-if="authors.length > 3" class="_button" type="button" @click="nextBatch">{{ i18n.ts._communityGrowth.next }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
			<button v-else-if="embedded" class="_button" type="button" @click="emit('expand')">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
			<MkA v-else to="/explore#users">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkLoading v-if="pending || loading"/>
		<button v-else-if="error" type="button" class="_textButton" @click="recommend">{{ i18n.ts.retry }}</button>
		<template v-else>
			<small v-if="embedded && !authors.length">{{ i18n.ts._communityGrowth.noPeople }}</small>
			<small v-else-if="topics.length && authors.length && !authors.some(item => item.tag)">{{ i18n.ts._communityGrowth.noMatches }}</small>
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
import { topicPath } from '@/utility/community-topics.js';
import { fetchTopicTrends } from '@/utility/topic-trends.js';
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
const trends = shallowRef<entities.HashtagsTrendResponse>([]);
const offset = ref(0);

function nextBatch() {
	offset.value = offset.value + 3 >= authors.value.length ? 0 : offset.value + 3;
}

watch([() => props.discovering, () => props.roomsEnabled, () => props.searching], async ([discovering, enabled, searching], _, onCleanup) => {
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	rooms.value = [];
	if (searching) return;
	try {
		if (!discovering) {
			const tags = await fetchTopicTrends();
			if (!controller.signal.aborted) trends.value = tags.slice(0, 4);
		} else if (enabled) {
			const result = await misskeyApi('chat/rooms/discover', { limit: 2, suggested: true }, undefined, controller.signal);
			if (!controller.signal.aborted) rooms.value = result;
		}
	} catch { /* Optional sidebar recommendations. */ }
}, { immediate: true });

const readingNote = inject<Ref<boolean> | null>('readingNote', null);
const reading = computed(() => !props.embedded && !!readingNote?.value);
const authorId = inject<Ref<string | null> | null>('readingAuthor', null);
const author = shallowRef<entities.UserDetailed | null>(null);

watch(() => reading.value && authorId?.value, async (userId, _, onCleanup) => {
	author.value = null;
	if (!userId) return;
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	const result = await misskeyApi('users/show', { userId }, undefined, controller.signal).catch(() => null);
	if (!controller.signal.aborted) author.value = result;
}, { immediate: true });

const { topics, loading } = useTopicSubscriptions();
const { people: authors, busy: pending, error, recommend } = useCreatorSuggestions(() => props.searching || reading.value || loading.value ? null : topics.value);
watch(authors, list => { if (offset.value >= list.length) offset.value = 0; });
</script>

<style lang="scss" module>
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

	span { flex: 1; }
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
