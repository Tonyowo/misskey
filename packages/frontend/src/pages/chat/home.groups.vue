<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<div v-if="!focusTarget" :class="$style.groupActions">
		<button class="_button" :aria-label="labels.backToChats" :title="labels.backToChats" @click="emit('back')"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
		<button class="_button" :aria-pressed="!showDiscover" @click="emit('focus', null)">{{ labels.groupHub }}</button>
		<button v-if="canManageGroups" class="_button" :aria-pressed="showDiscover" @click="emit('focus', 'discover')">{{ i18n.ts._community.publicRooms }}</button>
		<button v-if="canManageGroups" class="_button" :title="i18n.ts._community.newGroup" :aria-label="i18n.ts._community.newGroup" @click="createRoom"><i class="ti ti-plus" aria-hidden="true"></i></button>
		<button v-if="canManageGroups" class="_button" :title="i18n.ts._community.joinLink" :aria-label="i18n.ts._community.joinLink" @click="joinByLink"><i class="ti ti-link" aria-hidden="true"></i></button>
	</div>
	<MkInfo v-if="!canManageGroups">{{ i18n.ts._chat.chatIsReadOnlyForThisAccountOrServer }}</MkInfo>

	<div v-if="fetchError && !showDiscover" class="_gaps_s">
		<MkInfo warn>{{ i18n.ts._community.groupError }}</MkInfo>
		<div class="_buttons">
			<MkButton rounded @click="fetchAll()"><i class="ti ti-refresh"></i> {{ i18n.ts.retry }}</MkButton>
		</div>
	</div>

	<section v-if="showDiscover" class="_gaps_s">
		<div :class="$style.discoverControls">
			<MkInput
				v-model="discoverQuery"
				:maxLength="100"
				:placeholder="i18n.ts._groupChat.searchGroup"
				type="search"
				:ariaLabel="i18n.ts._groupChat.searchGroup"
				@enter="searchDiscover"
			>
				<template #prefix><i class="ti ti-search"></i></template>
			</MkInput>
			<MkButton rounded @click="searchDiscover">{{ i18n.ts._groupChat.search }}</MkButton>
		</div>
		<div v-if="suggestions.length" class="_gaps_s">
			<h3 :class="$style.sectionTitle"><i class="ti ti-sparkles" aria-hidden="true"></i> {{ daily.suggested }}</h3>
			<small>{{ daily.suggestionHint }}</small>
			<XRoom v-for="room in suggestions" :key="room.id" :room="room"/>
		</div>
		<div v-if="directory.length" class="_gaps_s">
			<h3 v-if="suggestions.length" :class="$style.sectionTitle">{{ daily.others }}</h3>
			<XRoom v-for="room in directory" :key="room.id" :room="room"/>
		</div>
		<MkResult v-else-if="!suggestions.length && !recommending && !discoverFetching && !discoverError" type="empty" :emptyIcon="submittedQuery ? 'ti-search' : 'ti-users-group'" :text="submittedQuery ? i18n.ts.notFound : i18n.ts._groupChat.noPublic">
			<button v-if="submittedQuery" class="_button _link" @click="discoverQuery = ''; searchDiscover()">{{ i18n.ts.reset }}</button>
		</MkResult>
		<div v-if="discoverError" class="_gaps_s">
			<MkInfo warn>{{ i18n.ts._groupChat.failed }}</MkInfo>
			<div class="_buttons">
				<MkButton rounded @click="refreshDiscover"><i class="ti ti-refresh"></i> {{ i18n.ts.retry }}</MkButton>
			</div>
		</div>
		<MkLoading v-if="discoverFetching || (recommending && !discoverRooms.length)"/>
		<div v-if="discoverHasMore && !discoverFetching && !discoverError" class="_buttons">
			<MkButton rounded @click="loadMoreDiscover"><i class="ti ti-chevron-down"></i> {{ i18n.ts._groupChat.more }}</MkButton>
		</div>
	</section>

	<div v-if="!focusTarget && !showDiscover && (tasks.length || (summaryFailed && approvalRooms.length))" :class="$style.filters">
		<button v-for="item in tasks" :key="item.target" type="button" class="_button" :class="$style.filterChip" @click="emit('focus', item.target)">
			{{ item.label }}<template v-if="!summaryFailed"> · {{ item.count }}</template>
		</button>
		<button v-if="summaryFailed && !tasks.some(task => task.target === 'approvals') && approvalRooms.length" type="button" class="_button" :class="$style.filterChip" @click="emit('focus', 'approvals')">{{ i18n.ts._community.approvals }}</button>
	</div>
	<MkLoading v-if="focusTarget && fetching && !hasTasks"/>
	<MkResult v-else-if="focusTarget && !fetchError && !hasTasks && !hasMore" type="empty" emptyIcon="ti-list-check" :text="labels.noTasks"/>

	<section v-if="focusTarget === 'invitations' && invitations.length > 0" class="_gaps_s">
		<h2 :class="$style.sectionTitle">{{ i18n.ts._community.invitations }}</h2>
		<MkFolder v-for="(invitation, index) in invitations" :key="invitation.id" :defaultOpen="index === 0" :canPage="false">
			<template #icon><i class="ti ti-users-group"></i></template>
			<template #label>{{ invitation.room.name }}</template>
			<template #suffix><MkTime :time="invitation.createdAt"/></template>
			<template v-if="canManageGroups" #footer>
				<MkInfo v-if="roomJoinBlock(invitation.room)" warn>{{ roomJoinBlock(invitation.room) }}</MkInfo>
				<div class="_buttons">
					<MkButton primary rounded :disabled="busy.has(invitation.id) || !!roomJoinBlock(invitation.room)" @click="act(invitation.id, () => acceptInvitation(invitation))"><i class="ti ti-check"></i> {{ labels.join }}</MkButton>
					<MkButton rounded danger :disabled="busy.has(invitation.id)" @click="act(invitation.id, () => ignoreInvitation(invitation))"><i class="ti ti-x"></i> {{ labels.ignore }}</MkButton>
				</div>
			</template>

			<div class="_gaps_s">
				<div>{{ invitation.room.description === '' ? i18n.ts.noDescription : invitation.room.description }}</div>
			</div>
		</MkFolder>
	</section>

	<section v-if="focusTarget === 'requests' && requests.length > 0" class="_gaps_s">
		<h2 :class="$style.sectionTitle">{{ i18n.ts._community.requests }}</h2>
		<MkFolder v-for="(request, index) in requests" :key="request.id" :defaultOpen="index === 0" :canPage="false">
			<template #icon><i class="ti ti-send"></i></template>
			<template #label>{{ request.room.name }}</template>
			<template #suffix><MkTime :time="request.createdAt"/></template>

			<div class="_gaps_s">
				<XRoom :room="request.room"/>
				<MkInfo v-if="request.message">{{ request.message }}</MkInfo>
			</div>
		</MkFolder>
	</section>

	<section v-if="focusTarget === 'approvals' && approvalRooms.length > 0" class="_gaps_s">
		<h2 :class="$style.sectionTitle">{{ i18n.ts._community.groupReview }}</h2>
		<MkFolder
			v-for="(approvalRoom, index) in approvalRooms"
			:key="approvalRoom.id + (index === 0 ? '-first' : '')"
			:defaultOpen="index === 0"
			:canPage="false"
			@opened="fetchApprovalRequests(approvalRoom)"
		>
			<template #icon><i class="ti ti-shield-check"></i></template>
			<template #label>{{ approvalRoom.name }}</template>
			<template #suffix>{{ i18n.tsx._messageCenter.pending({ count: approvalRoom.pendingRequestCount ?? 0 }) }}</template>

			<div class="_gaps_s">
				<MkInfo v-if="approvalRoom.isPaused" warn>{{ i18n.ts._roomModeration.paused }}</MkInfo>
				<MkInfo v-else-if="approvalRoom.memberCount >= approvalRoom.maxMembers" warn>{{ daily.full }}</MkInfo>
				<div v-if="approvalLoadingRoomIds.includes(approvalRoom.id)">
					<MkLoading/>
				</div>

				<div v-else-if="approvalErrors[approvalRoom.id]" class="_gaps_s">
					<MkInfo warn>{{ labels.queueError }}</MkInfo>
					<div class="_buttons">
						<MkButton rounded @click="fetchApprovalRequests(approvalRoom, true)"><i class="ti ti-refresh"></i> {{ i18n.ts.retry }}</MkButton>
					</div>
				</div>

				<div v-else-if="approvalRequestsByRoom[approvalRoom.id]?.length" class="_gaps_s">
					<div v-for="request in approvalRequestsByRoom[approvalRoom.id]" :key="request.id" :class="$style.requestCard">
						<MkA :class="$style.requestUser" :to="userPage(request.user)">
							<MkUserCardMini :user="request.user" :withChart="false"/>
						</MkA>
						<small><MkTime :time="request.createdAt" mode="detail"/></small>
						<div :class="$style.requestMessage">{{ request.message || daily.noMessage }}</div>
						<div v-if="canManageGroups" class="_buttons">
							<MkButton rounded primary :disabled="busy.has(request.id) || approvalRoom.isPaused || approvalRoom.memberCount >= approvalRoom.maxMembers" @click="act(request.id, () => decide(approvalRoom, request, true))"><i class="ti ti-check" aria-hidden="true"></i> {{ labels.accept }}</MkButton>
							<MkButton rounded danger :disabled="busy.has(request.id)" @click="act(request.id, () => decide(approvalRoom, request, false))"><i class="ti ti-x" aria-hidden="true"></i> {{ labels.decline }}</MkButton>
						</div>
					</div>
					<MkButton v-if="moreRequests.has(approvalRoom.id)" rounded @click="fetchApprovalRequests(approvalRoom, true, true)">{{ i18n.ts.loadMore }}</MkButton>
				</div>

				<MkResult v-else type="empty" emptyIcon="ti-list-check" :text="labels.noTasks"/>
			</div>
		</MkFolder>
	</section>

	<section v-if="!focusTarget && !showDiscover" class="_gaps_s">
		<div v-if="allRooms.length > 1 || hasMore || roomFilter !== 'all'" :class="$style.filters">
			<button
				v-for="item in filterItems"
				:key="item.value"
				class="_button"
				:class="[$style.filterChip, roomFilter === item.value ? $style.filterChipActive : null]"
				:aria-pressed="roomFilter === item.value"
				@click="roomFilter = item.value"
			>
				{{ item.label }}
			</button>
		</div>

		<div v-if="filteredRooms.length > 0" class="_gaps_s">
			<XRoom v-for="room in filteredRooms" :key="room.id" :room="room"/>
		</div>
		<MkResult v-else-if="!fetching && !fetchError" type="empty" emptyIcon="ti-users-group" :text="i18n.ts._groupChat.noGroups"/>
		<MkLoading v-if="fetching"/>
	</section>
	<MkButton v-if="hasMore && !showDiscover" rounded :disabled="fetching" @click="fetchAll(true)">{{ i18n.ts.loadMore }}</MkButton>
</div>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { url } from '@@/js/config.js';
import XRoom from './XRoom.vue';
import type { ChatHomeFocusTarget } from './home.route.js';
import {
	applyChatRoomPatch,
	emitChatHomeInvalidated,
	emitChatRoomCollectionsInvalidated,
	emitChatRoomUpdated,
	removeById,
	shouldRefreshChatCollections,
} from './state.js';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkResult from '@/components/global/MkResult.vue';
import MkTime from '@/components/global/MkTime.vue';
import MkInput from '@/components/MkInput.vue';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import { useGlobalEvent } from '@/events.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { ensureSignin } from '@/i.js';
import { parseRoomLink, roomJoinBlock } from './room-join-cta.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { userPage } from '@@/js/user.js';
import { useRouter } from '@/router.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const $i = ensureSignin();
const canManageGroups = computed(() => $i.policies.chatAvailability === 'available');

type GroupFilter = 'all' | 'managed' | 'joined';
const labels = i18n.ts._messageCenter;

const router = useRouter();

const props = defineProps<{
	discover?: boolean;
	focusTarget: ChatHomeFocusTarget | null;
	summaryFailed: boolean;
	tasks: { target: ChatHomeFocusTarget; label: string; count: number }[];
}>();
const emit = defineEmits<{ focus: [target: ChatHomeFocusTarget | null]; back: [] }>();

const fetching = ref(true);
const fetchError = ref(false);
const hasMore = ref(false);
const moreRequests = ref(new Set<string>());
let moreOwned = false;
let moreJoined = false;
const busy = ref(new Set<string>());
const roomFilter = ref<GroupFilter>('all');
const showDiscover = computed(() => !!props.discover && canManageGroups.value && !props.focusTarget);
const ownedRooms = ref<Misskey.entities.ChatRoom[]>([]);
const joiningMemberships = ref<Misskey.entities.ChatRoomMembership[]>([]);
const invitations = ref<Misskey.entities.ChatRoomInvitation[]>([]);
const requests = ref<Misskey.entities.ChatRoomJoinRequest[]>([]);
const discoverRooms = ref<Misskey.entities.ChatRoom[]>([]);
const daily = i18n.ts._roomDaily;
const { topics, refresh: refreshTopics } = useTopicSubscriptions(() => showDiscover.value);
const suggestions = ref<Misskey.entities.ChatRoom[]>([]);
const directory = computed(() => discoverRooms.value.filter(r => !r.isJoined && !suggestions.value.some(item => item.id === r.id)));
const discoverFetching = ref(false);
const discoverError = ref(false);
const discoverQuery = ref('');
const submittedQuery = ref('');
let discoverRevision = 0;
const discoverUntilId = ref<string | null>(null);
const discoverHasMore = ref(false);
const approvalRequestsByRoom = ref<Partial<Record<string, Misskey.entities.ChatRoomJoinRequest[]>>>({});
const approvalErrors = ref<Partial<Record<string, boolean>>>({});
const approvalLoadingRoomIds = ref<string[]>([]);
const filterItems: { value: GroupFilter; label: string }[] = [{
	value: 'all',
	label: i18n.ts._groupChat.all,

}, {
	value: 'managed',
	label: i18n.ts._groupChat.managed,
}, {
	value: 'joined',
	label: i18n.ts._groupChat.joined,
}];

const allRooms = computed(() => {
	const roomMap = new Map<string, Misskey.entities.ChatRoom>();

	for (const room of ownedRooms.value) {
		roomMap.set(room.id, room);
	}

	for (const membership of joiningMemberships.value) {
		if (membership.room == null) continue;
		if (!roomMap.has(membership.room.id)) {
			roomMap.set(membership.room.id, membership.room);
		}
	}

	return [...roomMap.values()].sort((a, b) => {
		const pendingDiff = (b.pendingRequestCount ?? 0) - (a.pendingRequestCount ?? 0);
		if (pendingDiff !== 0) return pendingDiff;

		const aRolePriority = a.myRole === 'owner' ? 0 : a.myRole === 'admin' ? 1 : 2;
		const bRolePriority = b.myRole === 'owner' ? 0 : b.myRole === 'admin' ? 1 : 2;
		if (aRolePriority !== bRolePriority) return aRolePriority - bRolePriority;

		if (a.memberCount !== b.memberCount) return b.memberCount - a.memberCount;
		return b.id.localeCompare(a.id);
	});
});

const filteredRooms = computed(() => {
	switch (roomFilter.value) {
		case 'managed':
			return allRooms.value.filter(room => room.myRole === 'owner' || room.myRole === 'admin');
		case 'joined':
			return allRooms.value.filter(room => room.myRole !== 'owner' && room.myRole !== 'admin');
		case 'all':
		default:
			return allRooms.value;
	}
});

const approvalRooms = computed(() => allRooms.value.filter(room => room.canManageJoinRequests && (room.pendingRequestCount ?? 0) > 0));
const hasTasks = computed(() => invitations.value.length || requests.value.length || approvalRooms.value.length);

let recommendationVersion = 0;
const recommending = ref(false);

async function recommendRooms() {
	const version = ++recommendationVersion;
	recommending.value = true;
	try {
		await refreshTopics();
		if (version !== recommendationVersion) return;
		const picks = await misskeyApi('chat/rooms/discover', {
			limit: 3, suggested: true, topics: topics.value.filter(t => t.length <= 64).slice(0, 12),
		}, undefined, AbortSignal.timeout?.(8000));
		if (version === recommendationVersion) suggestions.value = picks;
	} catch {
		if (version === recommendationVersion) suggestions.value = [];
	} finally {
		if (version === recommendationVersion) recommending.value = false;
	}
}

async function fetchDiscoverRooms(options?: {
	append?: boolean;
}) {
	const request = ++discoverRevision;
	discoverFetching.value = true;
	discoverError.value = false;
	try {
		if (!options?.append && !submittedQuery.value) void recommendRooms();
		const rooms = await misskeyApi('chat/rooms/discover', {
			limit: 30, excludeJoined: true, query: submittedQuery.value || undefined,
			untilId: options?.append ? discoverUntilId.value ?? undefined : undefined,
		});
		if (request !== discoverRevision) return;
		const nextRooms = rooms.filter(room => !room.isJoined);
		discoverRooms.value = options?.append ? [...discoverRooms.value, ...nextRooms.filter(room => !discoverRooms.value.some(existing => existing.id === room.id))] : nextRooms;
		discoverHasMore.value = rooms.length === 30;
		discoverUntilId.value = rooms.length > 0 ? rooms[rooms.length - 1].id : null;
	} catch {
		if (request === discoverRevision) discoverError.value = true;
	} finally {
		if (request === discoverRevision) discoverFetching.value = false;
	}
}

let active = false;
let revision = 0;
let refreshQueued = false;

function refresh() {
	if (!active || refreshQueued) return;
	refreshQueued = true;
	queueMicrotask(() => {
		refreshQueued = false;
		if (active) void fetchAll();
	});
}

async function fetchAll(append = false) {
	const id = ++revision;
	fetching.value = true;
	fetchError.value = false;
	try {
		if (props.focusTarget === 'invitations') {
			const items = await misskeyApi('chat/rooms/invitations/inbox', { limit: 100, untilId: append ? invitations.value.at(-1)?.id : undefined });
			if (id !== revision) return;
			invitations.value = append ? [...invitations.value, ...items] : items;
			hasMore.value = items.length === 100;
		} else if (props.focusTarget === 'requests') {
			const items = await misskeyApi('chat/rooms/requests/mine', { limit: 100, untilId: append ? requests.value.at(-1)?.id : undefined });
			if (id !== revision) return;
			requests.value = append ? [...requests.value, ...items] : items;
			hasMore.value = items.length === 100;
		} else {
			const [owned, joined] = await Promise.all([
				append && !moreOwned ? [] : misskeyApi('chat/rooms/owned', { limit: 100, untilId: append ? ownedRooms.value.at(-1)?.id : undefined }),
				append && !moreJoined ? [] : misskeyApi('chat/rooms/joining', { limit: 100, untilId: append ? joiningMemberships.value.at(-1)?.id : undefined }),
			]);
			if (id !== revision) return;
			ownedRooms.value = append ? [...ownedRooms.value, ...owned] : owned;
			joiningMemberships.value = append ? [...joiningMemberships.value, ...joined] : joined;
			moreOwned = owned.length === 100;
			moreJoined = joined.length === 100;
			hasMore.value = moreOwned || moreJoined;
			if (props.focusTarget === 'approvals') {
				const openRooms = approvalRooms.value.filter((room, index) => index === 0 || approvalRequestsByRoom.value[room.id]);
				for (const room of openRooms) void fetchApprovalRequests(room, true);
			}
		}
	} catch {
		if (id === revision) fetchError.value = true;
	} finally {
		if (id === revision) fetching.value = false;
	}
}

async function createRoom() {
	const { canceled, result } = await os.form(i18n.ts._groupChat.create, {
		name: {
			type: 'string',
			label: i18n.ts._groupChat.name,
			required: true,
		},
		description: {
			type: 'string',
			label: i18n.ts.description,
			description: i18n.ts._groupChat.discover,
			required: false,
			multiline: true,
		},
	});
	if (canceled) return;

	const name = result.name.trim();
	if (name.length === 0) {
		await os.alert({
			type: 'warning',
			text: i18n.ts._groupChat.enterName,
		});
		return;
	}

	const room = await os.apiWithDialog('chat/rooms/create', {
		name,
		description: result.description?.trim() || undefined,
	});

	router.push('/chat/room/:roomId', {
		params: {
			roomId: room.id,
		},
	});
}

watch(showDiscover, visible => {
	if (visible && active) void refreshDiscover();
});

async function refreshDiscover() {
	discoverUntilId.value = null;
	await fetchDiscoverRooms();
}

async function searchDiscover() {
	recommendationVersion++;
	recommending.value = false;
	suggestions.value = [];
	submittedQuery.value = discoverQuery.value.trim();
	discoverRooms.value = [];
	discoverHasMore.value = false;
	await refreshDiscover();
}

async function loadMoreDiscover() {
	if (!discoverHasMore.value) return;
	await fetchDiscoverRooms({ append: true });
}

function patchRoomCollections(roomId: string, patch: Partial<Misskey.entities.ChatRoom>) {
	ownedRooms.value = ownedRooms.value.map(room => room.id === roomId ? {
		...room,
		...patch,
	} : room);
	discoverRooms.value = discoverRooms.value.map(room => room.id === roomId ? {
		...room,
		...patch,
	} : room);
	joiningMemberships.value = joiningMemberships.value.map(membership => applyChatRoomPatch(membership, {
		roomId,
		patch,
	}));
}

async function fetchApprovalRequests(room: Misskey.entities.ChatRoom, force = false, append = false) {
	if (!force && approvalRequestsByRoom.value[room.id] != null) return;
	if (approvalLoadingRoomIds.value.includes(room.id)) return;

	approvalLoadingRoomIds.value = [...approvalLoadingRoomIds.value, room.id];
	approvalErrors.value = {
		...approvalErrors.value,
		[room.id]: false,
	};

	try {
		const previous = append ? approvalRequestsByRoom.value[room.id] ?? [] : [];
		const result = await misskeyApi('chat/rooms/requests/list', {
			roomId: room.id,
			limit: 30,
			untilId: previous.at(-1)?.id,
		});
		approvalRequestsByRoom.value[room.id] = [...previous, ...result];
		if (result.length === 30) moreRequests.value.add(room.id);
		else moreRequests.value.delete(room.id);
	} catch {
		approvalErrors.value = {
			...approvalErrors.value,
			[room.id]: true,
		};
	} finally {
		approvalLoadingRoomIds.value = approvalLoadingRoomIds.value.filter(id => id !== room.id);
	}
}

async function act(id: string, action: () => Promise<void>) {
	if (!canManageGroups.value || busy.value.has(id)) return;
	busy.value.add(id);
	try {
		await action();
	} catch {
		// apiWithDialog shows the error. Reconcile decisions by other admins.
		emitChatHomeInvalidated({ reason: 'room-task-failed' });
		refresh();
	} finally {
		busy.value.delete(id);
	}
}

async function decide(room: Misskey.entities.ChatRoom, request: Misskey.entities.ChatRoomJoinRequest, accept: boolean) {
	const params = { roomId: room.id, userId: request.userId, requestId: request.id };
	if (accept) {
		await os.apiWithDialog('chat/rooms/requests/accept', params, undefined, {
			'a8844dab-b854-4c8c-ba88-f8eb4a93a71b': { title: room.name, text: labels.roomFull },
			'f5648269-cf9d-4e13-9075-b9fba45f81e7': { title: room.name, text: labels.banned },
		});
	} else {
		const { canceled } = await os.confirm({ type: 'warning', title: daily.decline, text: room.name + ' · @' + request.user.username, plainText: true });
		if (canceled) return;
		await os.apiWithDialog('chat/rooms/requests/reject', params);
	}
	approvalRequestsByRoom.value[room.id] = (approvalRequestsByRoom.value[room.id] ?? []).filter(item => item.id !== request.id);
	emitChatRoomUpdated(room.id, {
		pendingRequestCount: Math.max((room.pendingRequestCount ?? 1) - 1, 0),
		...(accept ? { memberCount: room.memberCount + 1 } : {}),
	});
	emitChatRoomCollectionsInvalidated(room.id, ['requests', 'counts', 'joiningRooms', 'ownedRooms']);
	emitChatHomeInvalidated({
		reason: accept ? 'room-join-request-accepted-from-groups' : 'room-join-request-rejected-from-groups',
		roomId: room.id,
		scopes: ['requests', 'counts', 'joiningRooms', 'ownedRooms'],
	});
}

async function joinByLink() {
	const { canceled, result } = await os.inputText({
		title: i18n.ts._groupChat.joinLink,
		text: i18n.ts._groupChat.paste,
	});
	if (canceled || !result) return;

	try {
		const parsed = parseRoomLink(result, url);
		if (!parsed) throw new Error('invalid invite link');
		router.push('/chat/room/:roomId', {
			params: { roomId: parsed.roomId },
			query: parsed.inviteCode ? { inviteCode: parsed.inviteCode } : {},
		});
	} catch {
		os.alert({
			type: 'error',
			title: i18n.ts._groupChat.joinLink,
			text: i18n.ts._groupChat.invalid,
		});
	}
}

async function acceptInvitation(invitation: Misskey.entities.ChatRoomInvitation) {
	await os.apiWithDialog('chat/rooms/join', {
		roomId: invitation.room.id,
	});

	invitations.value = removeById(invitations.value, invitation.id);
	emitChatRoomUpdated(invitation.room.id, {
		isJoined: true,
		invitationExists: false,
		joinRequestExists: false,
		memberCount: invitation.room.memberCount + 1,
	});
	emitChatRoomCollectionsInvalidated(invitation.room.id, ['myInvitations', 'joiningRooms', 'myRequests']);
	emitChatHomeInvalidated({
		reason: 'room-joined-from-groups',
		roomId: invitation.room.id,
		scopes: ['myInvitations', 'joiningRooms', 'myRequests', 'counts'],
	});
}

async function ignoreInvitation(invitation: Misskey.entities.ChatRoomInvitation) {
	await os.apiWithDialog('chat/rooms/invitations/ignore', {
		roomId: invitation.room.id,
	});

	invitations.value = removeById(invitations.value, invitation.id);
	emitChatRoomUpdated(invitation.room.id, {
		invitationExists: false,
	});
	emitChatRoomCollectionsInvalidated(invitation.room.id, ['myInvitations']);
	emitChatHomeInvalidated({
		reason: 'room-invitation-ignored-from-groups',
		roomId: invitation.room.id,
		scopes: ['myInvitations', 'counts'],
	});
}

function activate() {
	if (!active) {
		active = true;
		refresh();
		if (showDiscover.value) void refreshDiscover();
	}
}

function deactivate() {
	active = false;
	revision++;
	recommendationVersion++;
	recommending.value = false;
	discoverRevision++;
	discoverFetching.value = false;
}

// The last task disappears from the summary when another moderator resolves it.
watch(() => props.tasks.find(task => task.target === props.focusTarget)?.count ?? 0, (count) => {
	if (props.focusTarget && (!fetching.value || count === 0)) refresh();
});

onMounted(activate);
onActivated(activate);
onDeactivated(deactivate);
onBeforeUnmount(deactivate);

useGlobalEvent('chatHomeInvalidated', ({ reason }) => {
	if (reason === 'visible' || reason === 'join-request-resolved') refresh();
});

useGlobalEvent('chatRoomUpdated', ({ roomId, patch }) => {
	patchRoomCollections(roomId, patch);
	if (patch.isJoined || patch.joinRequestExists || patch.isPaused) suggestions.value = removeById(suggestions.value, roomId);
	invitations.value = invitations.value.map(invitation => applyChatRoomPatch(invitation, {
		roomId,
		patch,
	}));
	requests.value = requests.value.map(request => applyChatRoomPatch(request, {
		roomId,
		patch,
	}));
});

useGlobalEvent('chatRoomCollectionsInvalidated', (payload) => {
	if (!shouldRefreshChatCollections(payload, ['joiningRooms', 'ownedRooms', 'myInvitations', 'myRequests', 'counts'])) return;
	refresh();
	if (active && showDiscover.value) {
		void fetchDiscoverRooms();
	}
});

</script>

<style lang="scss" module>
.groupActions {
	display: flex;
	align-items: center;
	border-bottom: 1px solid var(--MI_THEME-divider);

	button {
		min-width: 44px;
		min-height: 48px;
		overflow-wrap: anywhere;
		i { font-size: 19px; }
		&:hover { color: var(--MI_THEME-accent); }
		&[aria-pressed] { flex: 1; }
		&[aria-pressed=true] {
			color: var(--MI_THEME-accent);
			font-weight: 600;
			box-shadow: inset 0 -2px var(--MI_THEME-accent);
		}
	}
}

.discoverControls {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: center;
	gap: 12px;
}

.sectionTitle {
	margin: 0;
	font-size: 1rem;
	font-weight: 700;
}

.requestCard {
	padding: 14px;
	border-radius: 16px;
	border: 1px solid color-mix(in srgb, var(--MI_THEME-divider) 72%, transparent);
	background: color-mix(in srgb, var(--MI_THEME-panel) 96%, var(--MI_THEME-bg) 4%);
}

.requestUser {
	display: block;
}

.requestMessage {
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	margin: 8px 0 12px;
	font-size: 0.92rem;
	line-height: 1.5;
	color: color-mix(in srgb, var(--MI_THEME-fg) 82%, transparent);
}

.filters {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.filterChip {
	min-height: 40px;
	padding: 6px 12px;
	border-radius: 999px;
	font-size: 0.9rem;
	background: color-mix(in srgb, var(--MI_THEME-bg) 82%, var(--MI_THEME-panel) 18%);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-divider) 78%, transparent);
}

.filterChipActive {
	color: var(--MI_THEME-accent);
	background: color(from var(--MI_THEME-accent) srgb r g b / 0.12);
	border-color: color(from var(--MI_THEME-accent) srgb r g b / 0.32);
}
</style>
