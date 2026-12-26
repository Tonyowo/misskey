<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.sidebar, { [$style.embedded]: embedded }]">
	<XQuickSearch v-if="!embedded && !searching" :class="$style.search" :tags="trends.map(row => row.tag)"/>
	<section v-if="!embedded && discovering" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-hash" aria-hidden="true"></i>
			<strong>{{ i18n.ts._community.myTopics }}</strong>
			<MkA to="/explore#subscriptions">{{ i18n.ts.all }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkLoading v-if="loading"/>
		<MkError v-else-if="failed" @retry="refresh"/>
		<small v-else-if="!topics.length">{{ i18n.ts._community.topicsHint }}</small>
		<MkA v-for="tag in topics.slice(0, 5)" :key="tag" :to="topicPath(tag)" :class="$style.topic">
			<span class="_nowrap">#{{ tag }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</section>
	<section v-else-if="!embedded && trends.length" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-flame" aria-hidden="true"></i>
			<strong>{{ i18n.ts._communityContent.trending }}</strong>
			<MkA to="/explore#topics">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkA v-for="(stat, index) in trends" :key="stat.tag" :to="topicPath(stat.tag)" :class="$style.topic">
			<b>{{ index + 1 }}</b>
			<span class="_nowrap">{{ stat.tag }}</span>
			<small>{{ i18n.tsx._communitySearch.volume({ n: stat.posts }) }}</small>
		</MkA>
	</section>
	<MkA v-else-if="!embedded" class="_panel" :class="[$style.panel, $style.topic]" to="/explore#topics">
		<i class="ti ti-hash" aria-hidden="true"></i><span>{{ i18n.ts._community.findTopics }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
	</MkA>
	<section v-if="embedded || pending || loading || error || authors.length" class="_panel" :class="$style.panel">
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
			<small v-else-if="embedded && topics.length && authors.length && !authors.some(item => item.tag)">{{ i18n.ts._communityGrowth.noMatches }}</small>
			<MkCreatorRow v-for="(item, index) in authors" v-show="index >= offset && index < offset + 3" :key="item.user.id + (item.note?.id ?? '')" :item="item" compact/>
			<div v-if="embedded" :class="$style.creatorLinks">
				<button type="button" class="_button" @click="emit('expand')"><i class="ti ti-adjustments-horizontal" aria-hidden="true"></i> {{ i18n.ts._communityGrowth.editInterests }}</button>
				<MkA to="/works/peers"><i class="ti ti-users" aria-hidden="true"></i> {{ i18n.ts._communityGrowth.reviewPeers }}</MkA>
			</div>
		</template>
	</section>
	<section v-if="roomsEnabled && rooms.length" class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-messages" aria-hidden="true"></i>
			<strong>{{ i18n.ts._community.publicRooms }}</strong>
			<MkA to="/explore#groups">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkA v-for="room in rooms" :key="room.id" :to="'/chat/room/' + room.id" :class="$style.room">
			<img v-if="room.avatarUrl" :src="room.avatarUrl" alt="" loading="lazy" referrerpolicy="no-referrer"/>
			<i v-else class="ti ti-users-group" aria-hidden="true"></i>
			<span><strong class="_nowrap" :title="room.name">{{ room.name }}</strong><small>{{ i18n.tsx.nUsers({ n: room.memberCount }) }} · {{ roomStatus(room) }}</small></span>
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
import XQuickSearch from './quick-search.vue';
import { computed, ref, shallowRef, watch } from 'vue';
import { version } from '@@/js/config.js';
import type { entities } from 'misskey-js';
import { $i } from '@/i.js';
import { useGlobalEvent } from '@/events.js';
import { useRouter } from '@/router.js';
import { instance } from '@/instance.js';
import { roomJoinBlock } from '@/pages/chat/room-join-cta.js';
import { i18n } from '@/i18n.js';
import MkCreatorRow from '@/components/MkCreatorRow.vue';
import { useCreatorSuggestions } from '@/composables/use-creator-suggestions.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { miLocalStorage } from '@/local-storage.js';
import { topicPath, topicBoards, topicNames } from '@/utility/community-topics.js';
import type { TopicActivity } from '@/utility/community-topics.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const emit = defineEmits<{ expand: [] }>();
const props = defineProps<{ embedded?: boolean; roomsEnabled?: boolean }>();
const candidates = shallowRef<entities.ChatRoom[]>([]);
const rooms = computed(() => candidates.value.filter(isVisibleRoom).sort((a, b) => b.memberCount - a.memberCount).slice(0, 3));

function isVisibleRoom(room: entities.ChatRoom) {
	if (room.discoverability !== 'public' || room.isPaused || !room.name.trim()) return false;
	if (/^(?:test|测试|測試)(?:群|群聊|组|組|room)?[\s_0-9-]*$/iu.test(room.name.trim())) return false;
	// A capacity limit prevents joining, not opening an existing conversation.
	if (room.isJoined || room.ownerId === $i?.id) return true;
	return !roomJoinBlock(room) && (room.invitationExists || (room.allowJoinRequest && room.joinPolicy !== 'invite_only'));
}

function roomStatus(room: entities.ChatRoom) {
	const labels = i18n.ts._communityLayout;
	if (room.isJoined || room.ownerId === $i?.id) return labels.joinedRoom;
	if (room.invitationExists) return labels.inviteRoom;
	if (room.joinRequestExists) return labels.pendingRoom;
	return labels.requestRoom;
}

const source = computed(() => instance.repositoryUrl || (instance.providesTarball ? '/tarball/misskey-' + version + '.tar.gz' : null));
const trends = shallowRef<TopicActivity[]>([]);
const offset = ref(0);

function nextBatch() {
	offset.value = offset.value + 3 >= authors.value.length ? 0 : offset.value + 3;
}

watch(() => props.embedded, async (embedded, _, onCleanup) => {
	if (embedded || !$i) return;
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	try {
		const rows = await misskeyApi('hashtags/discover', {}, undefined, controller.signal);
		if (controller.signal.aborted) return;
		const hidden = miLocalStorage.getItemAsJson(`topicPicks:${$i.id}`)?.hidden;
		trends.value = topicBoards(rows, Array.isArray(hidden) ? topicNames(hidden) : []).hot.slice(0, 5);
	} catch { /* Keep the topic directory accessible offline. */ }
}, { immediate: true });

watch(() => props.roomsEnabled, async (enabled, _, onCleanup) => {
	candidates.value = [];
	if (!enabled || !$i) return;
	const viewer = $i.id;
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	// Suggestions exclude members and applicants. The public directory still excludes owners.
	const [directory, owned] = await Promise.all([
		misskeyApi('chat/rooms/discover', { limit: 30 }, undefined, controller.signal).catch(() => []),
		misskeyApi('chat/rooms/owned', { limit: 12 }, undefined, controller.signal).catch(() => []),
	]);
	if (controller.signal.aborted || $i?.id !== viewer) return;
	const merged = new Map(directory.map(room => [room.id, room]));
	for (const room of owned) {
		if (room.ownerId === viewer) merged.set(room.id, room);
	}
	candidates.value = [...merged.values()].filter(room => room.discoverability === 'public');
}, { immediate: true });

function updateRoom(roomId: string, patch: Partial<entities.ChatRoom>) {
	if (!candidates.value.some(room => room.id === roomId)) return;
	candidates.value = candidates.value.map(room => {
		if (room.id !== roomId) return room;
		const updated = { ...room, ...patch };
		// Join/leave signals may arrive twice, with or without the server's count.
		if (patch.memberCount == null && patch.isJoined != null && patch.isJoined !== !!room.isJoined) {
			updated.memberCount = Math.max(1, room.memberCount + (patch.isJoined ? 1 : -1));
		}
		return updated;
	});
}

useGlobalEvent('chatRoomUpdated', ({ roomId, patch }) => updateRoom(roomId, patch));
useGlobalEvent('chatJoinRequestResolved', ({ roomId, accepted }) => updateRoom(roomId, { isJoined: accepted, joinRequestExists: false }));
useGlobalEvent('chatHomeInvalidated', ({ roomId, reason }) => {
	if (roomId && reason === 'room-left') updateRoom(roomId, { isJoined: false });
	if (roomId && reason === 'room-deleted') candidates.value = candidates.value.filter(room => room.id !== roomId);
});
useGlobalEvent('authorExcluded', id => {
	candidates.value = candidates.value.filter(room => room.ownerId !== id);
});

const router = useRouter();
const searching = computed(() => router.currentRef.value.route.path === '/search');
const discovering = computed(() => {
	const route = router.currentRef.value;
	return searching.value || (route.route.path === '/explore' && route.props.get('initialTab') === 'topics');
});
const { topics, loading, failed, refresh } = useTopicSubscriptions();
const { people: authors, busy: pending, error, recommend } = useCreatorSuggestions(() => loading.value ? null : topics.value);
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

.sidebar > .search {
	position: sticky;
	top: 0;
	z-index: 10;
	padding-block: 14px 10px;
	margin-bottom: -10px;
	background: var(--MI_THEME-bg);
}

.sidebar {
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.topic, .panel header {
	display: flex;
	align-items: center;
	gap: 8px;
}

.panel {
	padding: 12px 20px 17px;
	box-shadow: var(--home-shadow);
	line-height: 1.5;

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

	strong, small { display: block; }
}

.embedded {
	gap: var(--home-gap, 12px);
	.room { grid-template-columns: 42px minmax(0, 1fr) auto; }
}
</style>
