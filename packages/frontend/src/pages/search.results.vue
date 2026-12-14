<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps" :aria-label="labels.results">
	<MkA v-if="mixed && tag && !tags.busy && !topicNames(tags.items).includes(tag)" :to="topicPath(tag)" class="_panel _link" :class="$style.item">
		<span class="_nowrap"><i class="ti ti-hash" aria-hidden="true"></i> {{ tag }}</span>
		<span>{{ i18n.ts._community.topic }} <i class="ti ti-chevron-right" aria-hidden="true"></i></span>
	</MkA>
	<div v-if="tab === 'notes'" class="_gaps_s">
		<div :class="$style.filters">
			<button v-for="item in filters" :key="item.key" class="_button" :aria-pressed="filter === item.key" @click="filter = item.key">{{ item.title }}</button>
		</div>
		<small v-if="filter !== 'latest'">{{ labels.filterHint }}</small>
	</div>
	<MkLoading v-if="pending && !sections.length"/>
	<MkResult v-else-if="!pending && !sections.length" type="empty" :text="labels.empty"/>
	<section v-for="section in sections" :key="section.key" class="_gaps_s">
		<div v-if="mixed" :class="$style.row">
			<strong>{{ section.title }}</strong>
			<button class="_textButton" @click="emit('select', section.key)">{{ labels.seeAll }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
		</div>
		<template v-if="section.key === 'topics'">
			<MkInfo v-if="failed" warn>{{ i18n.ts._community.topicSyncError }} <button class="_textButton" @click="refresh">{{ i18n.ts.retry }}</button></MkInfo>
			<div v-for="tag in topicNames(tags.items)" :key="tag" class="_panel" :class="$style.item">
				<MkA class="_nowrap" :to="topicPath(tag)">#{{ tag }}</MkA>
				<button v-if="$i" class="_textButton" :aria-pressed="topics.includes(tag)" :disabled="saving || loading || failed" :aria-label="(topics.includes(tag) ? i18n.ts._community.stopFollowingTopic : i18n.ts._community.followTopic) + ' #' + tag" @click="toggle(tag)">
					{{ topics.includes(tag) ? i18n.ts._community.followingTopic : i18n.ts._community.subscriptions }}
				</button>
			</div>
		</template>
		<template v-else-if="section.key === 'users'">
			<div v-for="user in users.items" :key="user.id" class="_panel" :class="$style.item">
				<MkAvatar :user="user" :class="$style.avatar"/>
				<MkA :to="userPage(user)" :class="$style.name">
					<div class="_nowrap"><MkUserName :user="user"/></div>
					<MkAcct :user="user" class="_nowrap"/>
				</MkA>
				<MkFollowButton v-if="$i && user.id !== $i.id && 'isLocked' in user" :user="user" full/>
			</div>
		</template>
		<template v-else-if="section.key === 'notes'">
			<MkNote v-for="note in posts" :key="note.id" class="_panel" :note="note" withHardMute/>
			<MkResult v-if="!posts.length && notes.items.length" type="empty" :text="labels.empty"/>
		</template>
		<template v-else-if="section.key === 'channels'">
			<MkChannelPreview v-for="channel in channels.items" :key="channel.id" :channel="channel"/>
		</template>
		<template v-else-if="section.key === 'groups'">
			<XRoom v-for="room in groups.items" :key="room.id" :room="room"/>
		</template>
		<MkError v-if="section.error" @retry="section.load"/>
		<MkButton v-else-if="!mixed && section.more" rounded center :disabled="section.busy" @click="section.load">{{ section.key === 'notes' ? labels.morePosts : i18n.ts.loadMore }}</MkButton>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, shallowReactive } from 'vue';
import type { entities } from 'misskey-js';
import { userPage } from '@@/js/user.js';
import XRoom from './chat/XRoom.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkNote from '@/components/MkNote.vue';
import MkChannelPreview from '@/components/MkChannelPreview.vue';
import MkFollowButton from '@/components/MkFollowButton.vue';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { topicName, topicNames, topicPath } from '@/utility/community-topics.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';

// The parent keys each search by term and tab so delayed responses stay in their original page.
const props = defineProps<{ query: string; tab: string; tabs: { key: string; title: string }[] }>();
const emit = defineEmits<{ select: [tab: string] }>();
const labels = i18n.ts._communitySearch;
const mixed = props.tab === 'all';
const limit = mixed ? 2 : 15;
const { topics, failed, saving, loading, refresh, toggle } = useTopicSubscriptions();
const tag = topicName(props.query);
const query = props.query.startsWith('#') && tag ? tag : props.query;
const filters = [
	{ key: 'latest', title: labels.latest },
	{ key: 'popular', title: labels.popular },
	{ key: 'media', title: labels.media },
	{ key: 'poll', title: i18n.ts.poll },
];
const filter = ref('latest');

function section<T extends string | { id: string }>(key: string, fetchPage: (offset: number, untilId?: string) => Promise<T[]>) {
	const title = props.tabs.find(t => t.key === key)?.title;
	let offset = 0;
	const state = shallowReactive({
		key, title, busy: false, error: false, more: false, items: [] as T[],
		async load() {
			if (state.busy) return;
			state.busy = true;
			state.error = false;
			try {
				const last = state.items.at(-1);
				const page = await fetchPage(offset, typeof last === 'string' ? undefined : last?.id);
				offset += limit;
				// A user may match both their name and their profile.
				const unique = new Map([...state.items, ...page].map(item => [typeof item === 'string' ? item : item.id, item]));
				state.items = [...unique.values()].slice(0, mixed ? limit : undefined);
				state.more = page.length >= limit;
			} catch {
				state.error = true;
			} finally {
				state.busy = false;
			}
		},
	});
	if (title && (mixed || props.tab === key)) void state.load();
	return state;
}

const users = section('users', offset => misskeyApi('users/search', {
	query, limit, offset, detail: true, origin: instance.federation === 'none' ? 'local' : 'combined',
}));
const tags = section('topics', offset => tag ? misskeyApi('hashtags/search', { query: tag, limit, offset }) : Promise.resolve([] as string[]));
const notes = section('notes', (_, untilId) => props.query.startsWith('#') && tag
	? misskeyApi('notes/search-by-tag', { tag, limit, untilId })
	: misskeyApi('notes/search', {
		query, limit, untilId, host: instance.noteSearchableScope === 'local' || instance.federation === 'none' ? '.' : undefined,
	}));
const channels = section('channels', (_, untilId) => misskeyApi('channels/search', { query, limit, untilId, type: 'nameAndDescription' }));
const groups = section('groups', (_, untilId) => misskeyApi('chat/rooms/discover', { query, limit, untilId }));
const results = [tags, users, notes, channels, groups];
const sections = computed(() => results.filter(s => s.items.length || s.error));
const pending = computed(() => results.some(s => s.busy));

function score(note: entities.Note) {
	return note.reactionCount + note.repliesCount + note.renoteCount;
}

const posts = computed(() => {
	switch (filter.value) {
		case 'media': return notes.items.filter(note => note.files?.some(file => /^(image|video)\//u.test(file.type)));
		case 'poll': return notes.items.filter(note => note.poll != null);
		case 'popular': return [...notes.items].sort((a, b) => score(b) - score(a));
		default: return notes.items;
	}
});
</script>

<style lang="scss" module>
.row, .item, .filters {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;

	button {
		flex: none;
		min-height: 44px;
	}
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
			color: var(--MI_THEME-fgOnAccent);
			background: var(--MI_THEME-accent);
		}
	}
}

.item {
	padding: 10px 16px;
}

.name {
	flex: 1;
	min-width: 0;
}

.avatar {
	width: 44px;
	height: 44px;
}
</style>
