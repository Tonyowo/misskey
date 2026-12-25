<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<section :class="$style.hero">
		<MkInfo v-if="$i.policies.chatAvailability !== 'available'">
			{{ $i.policies.chatAvailability === 'readonly' ? i18n.ts._chat.chatIsReadOnlyForThisAccountOrServer : i18n.ts._chat.chatNotAvailableForThisAccountOrServer }}
		</MkInfo>

		<div :class="$style.toolbar">
			<label :class="$style.search">
				<i class="ti ti-search" aria-hidden="true"></i>
				<input v-model="searchQuery" maxlength="100" type="search" :aria-label="i18n.ts._messageCenter.findChat" :placeholder="i18n.ts._messageCenter.findChat" @keydown.enter="!$event.isComposing && triggerImmediateSearch()">
			</label>
			<slot v-if="!searchMode" name="tools" :empty="emptyInbox"/>
			<button v-else class="_textButton" @click="clearSearch">{{ i18n.ts.cancel }}</button>
		</div>
	</section>

	<div v-if="!searchMode && !emptyInbox" :class="$style.filters" role="group" :aria-label="i18n.ts.filter">
		<button
			v-for="item in filterItems"
			:key="item.value"
			type="button"
			class="_button"
			:class="[$style.filterChip, currentFilter === item.value ? $style.filterChipActive : null]"
			:aria-pressed="currentFilter === item.value"
			@click="currentFilter = item.value"
		>
			<span>{{ item.label }}</span>
		</button>
	</div>

	<slot v-if="!searchMode"/>

	<MkChatHistories
		inbox
		:query="searchQuery"
		:filter="searchMode ? 'all' : currentFilter"
		:emptyActionLabel="currentFilter !== 'all' ? i18n.ts._messageCenter.allChats : $i.policies.chatAvailability === 'available' ? i18n.ts._community.startChat : undefined"
		@matches="hasConversations = $event"
		@emptyAction="onEmptyAction"
		@stats="onHistoryStats"
		@loadFailed="conversationCount = undefined"
	/>

	<MkFoldableSection v-if="searchMode && (!hasConversations || searching || searchFailed || searchResults.length > 0 || groupSearchResults.length > 0)" persistKey="chat-home-search-results">
		<template #header>{{ i18n.ts.searchResult }}</template>

		<div class="_gaps_s">
			<div v-if="searching">
				<MkLoading/>
			</div>
			<template v-else>
				<MkInfo v-if="searchFailed" warn>
					{{ i18n.ts._communityContent.syncFailed }} <button class="_textButton" @click="triggerImmediateSearch">{{ i18n.ts.retry }}</button>
				</MkInfo>
				<section v-if="searchResults.length > 0" class="_gaps_s">
					<div :class="$style.searchSectionHeader">
						<span>{{ i18n.ts._chat.messages }}</span>
						<span :class="$style.searchSectionMeta">{{ searchResults.length }}</span>
					</div>
					<div class="_gaps_s">
						<div v-for="message in searchResults" :key="message.id" :class="$style.searchResultItem">
							<XMessage :message="message" :isSearchResult="true"/>
						</div>
					</div>
				</section>

				<section v-if="groupSearchResults.length > 0" class="_gaps_s">
					<div :class="$style.searchSectionHeader">
						<span>{{ i18n.ts._chat.roomChat }}</span>
						<span :class="$style.searchSectionMeta">{{ groupSearchResults.length }}</span>
					</div>
					<div class="_gaps_s">
						<XRoom v-for="room in groupSearchResults" :key="room.id" :room="room"/>
					</div>
				</section>

				<MkResult v-if="!searchFailed && !hasConversations && searchResults.length === 0 && groupSearchResults.length === 0" type="empty" emptyIcon="ti-search" :text="i18n.ts._communitySearch.empty">
					<MkButton rounded :class="$style.retry" @click="clearSearch">{{ i18n.ts._viewFeedback.clear }}</MkButton>
				</MkResult>
			</template>
		</div>
	</MkFoldableSection>
</div>
</template>

<script lang="ts" setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import XMessage from './XMessage.vue';
import XRoom from './XRoom.vue';
import type { ChatConversationFilter, ChatHistoryStats } from './history-items.js';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { ensureSignin } from '@/i.js';
import MkFoldableSection from '@/components/MkFoldableSection.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkChatHistories from '@/components/MkChatHistories.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkResult from '@/components/global/MkResult.vue';
import { useGlobalEvent } from '@/events.js';

const $i = ensureSignin();

const props = withDefaults(defineProps<{
	filter?: ChatConversationFilter;
	query?: string;
}>(), {
	filter: 'all',
	query: '',
});

const emit = defineEmits<{
	(ev: 'unread', count: number): void;
	(ev: 'start'): void;
	(ev: 'empty', value: boolean): void;
	(ev: 'update:filter', value: ChatConversationFilter): void;
	(ev: 'update:query', value: string): void;
}>();

const searchQuery = ref(props.query);
const hasConversations = ref(false);
const searching = ref(false);
const searchFailed = ref(false);
const searchResults = ref<Misskey.entities.ChatMessage[]>([]);
const groupSearchResults = ref<Misskey.entities.ChatRoom[]>([]);
const currentFilter = ref<ChatConversationFilter>(props.filter);
const searchMode = computed(() => searchQuery.value.trim().length > 0);
const filterItems: { value: ChatConversationFilter; label: string }[] = [{
	value: 'all',
	label: i18n.ts.all,
}, {
	value: 'unread',
	label: i18n.ts.unread,
}, {
	value: 'direct',
	label: i18n.ts._community.directChat,
}, {
	value: 'group',
	label: i18n.ts._community.groupChat,
}];

let searchTimer: number | null = null;
let searchSerial = 0;

function roomMatchesQuery(room: Misskey.entities.ChatRoom, query: string) {
	const normalized = query.trim().toLowerCase();
	if (normalized === '') return true;

	return room.name.toLowerCase().includes(normalized) || room.description.toLowerCase().includes(normalized);
}

function clearSearchState() {
	searchFailed.value = false;
	searching.value = false;
	searchResults.value = [];
	groupSearchResults.value = [];
	searchSerial += 1;
}

function clearSearch() {
	searchQuery.value = '';
}

async function runSearch(rawQuery = searchQuery.value) {
	const query = rawQuery.trim();
	if (query.length === 0) {
		clearSearchState();
		return;
	}

	const serial = ++searchSerial;
	searchFailed.value = false;
	searching.value = true;

	try {
		const [messages, discoverRooms, ownedRooms, joiningRooms] = await Promise.allSettled([
			misskeyApi('chat/messages/search', {
				query,
				limit: 20,
			}),
			misskeyApi('chat/rooms/discover', {
				query,
				limit: 12,
			}),
			misskeyApi('chat/rooms/owned', { limit: 50 }),
			misskeyApi('chat/rooms/joining', { limit: 50 }),
		]);

		if (serial !== searchSerial) return;

		searchFailed.value = [messages, discoverRooms, ownedRooms, joiningRooms].some(result => result.status === 'rejected');
		const roomMap = new Map<string, Misskey.entities.ChatRoom>();
		for (const ownedRoom of (ownedRooms.status === 'fulfilled' ? ownedRooms.value : []).filter(item => roomMatchesQuery(item, query))) {
			roomMap.set(ownedRoom.id, ownedRoom);
		}
		for (const membership of joiningRooms.status === 'fulfilled' ? joiningRooms.value : []) {
			if (membership.room == null || !roomMatchesQuery(membership.room, query)) continue;
			roomMap.set(membership.room.id, membership.room);
		}
		for (const room of discoverRooms.status === 'fulfilled' ? discoverRooms.value : []) {
			if (!roomMap.has(room.id)) roomMap.set(room.id, room);
		}

		searchResults.value = messages.status === 'fulfilled' ? messages.value : [];
		groupSearchResults.value = [...roomMap.values()].toSorted((a, b) => {
			const aPriority = a.isJoined ? 0 : a.invitationExists ? 1 : 2;
			const bPriority = b.isJoined ? 0 : b.invitationExists ? 1 : 2;
			if (aPriority !== bPriority) return aPriority - bPriority;
			return b.memberCount - a.memberCount;
		});
	} catch {
		if (serial !== searchSerial) return;
		searchResults.value = [];
		groupSearchResults.value = [];
		searchFailed.value = true;
	} finally {
		if (serial === searchSerial) {
			searching.value = false;
		}
	}
}

function scheduleSearch() {
	if (searchTimer != null) {
		window.clearTimeout(searchTimer);
	}

	if (!searchMode.value) {
		clearSearchState();
		return;
	}

	searchSerial += 1;
	searching.value = true;
	searchTimer = window.setTimeout(() => {
		searchTimer = null;
		void runSearch();
	}, 280);
}

function triggerImmediateSearch() {
	if (searchTimer != null) {
		window.clearTimeout(searchTimer);
		searchTimer = null;
	}

	void runSearch();
}

const conversationCount = ref<number>();
const emptyInbox = computed(() => conversationCount.value === 0 && currentFilter.value === 'all' && !searchMode.value);
watch(emptyInbox, value => emit('empty', value));

function onEmptyAction() {
	if (currentFilter.value !== 'all') currentFilter.value = 'all';
	else emit('start');
}

function onHistoryStats(stats: ChatHistoryStats) {
	conversationCount.value = stats.all;
	emit('unread', stats.unread);
}

let active = false;

function activate() {
	if (active) return;
	active = true;
	if (searchMode.value) triggerImmediateSearch();
}

function deactivate() {
	active = false;
	searchSerial++;
	if (searchTimer != null) window.clearTimeout(searchTimer);
	searchTimer = null;
}

onMounted(activate);
onActivated(activate);
onDeactivated(deactivate);
onBeforeUnmount(deactivate);

useGlobalEvent('chatHomeInvalidated', () => {
	if (active && searchMode.value) scheduleSearch();
});

watch(() => props.filter, (value) => {
	if (value === currentFilter.value) return;
	currentFilter.value = value;
});

watch(() => props.query, (value) => {
	const nextValue = value ?? '';
	if (nextValue.trim() !== searchQuery.value.trim()) searchQuery.value = nextValue;
});

watch(currentFilter, (value) => {
	emit('update:filter', value);
});

watch(searchQuery, (value) => {
	if (active) {
		emit('update:query', value);
		scheduleSearch();
	}
});
</script>

<style lang="scss" module>
.hero {
	display: grid;
	gap: 14px;
}

.retry { margin: 0 auto; min-height: 44px; }

.toolbar {
	display: flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
	button { min-height: 44px; }
}
.search {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 8px;
	padding-inline: 14px;
	min-height: 44px;
	background: var(--MI_THEME-bg);
	border-radius: 24px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	&:focus-within { outline: 2px solid var(--MI_THEME-accent); }
	i { font-size: 18px; }
	input {
		&::placeholder { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
		background: transparent;
		border: none;
		color: var(--MI_THEME-fg);
		outline: none;
		font: inherit;
		min-height: 44px;
		@media (pointer: coarse) { font-size: 16px; }
		flex: 1;
		min-width: 0;
	}
}

.filters {
	display: flex;
	gap: 6px;
	margin-top: 7px;
	overflow-x: auto;
}

.filterChip {
	flex: 1 0 auto;
	min-height: 44px;
	padding-inline: 6px;
	border-radius: 999px;
	font-size: .92em;
	border-block: 6px solid transparent;
}

.filterChipActive {
	background: var(--MI_THEME-accentedBg);
	background-clip: padding-box;
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

.searchSectionHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	font-size: 0.95rem;
	font-weight: 700;
}

.searchSectionMeta {
	font-size: 0.82rem;
	color: color-mix(in srgb, var(--MI_THEME-fg) 62%, transparent);
}

.searchResultItem {
	padding: 12px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 12px;
}

</style>
