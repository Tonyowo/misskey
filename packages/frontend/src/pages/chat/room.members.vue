<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<MkButton v-if="canWrite && canInvite" primary rounded style="margin: 0 auto;" @click="inviteUser"><i class="ti ti-plus"></i> {{ i18n.ts._groupChat.invite }}</MkButton>

	<div :class="$style.memberCard">
		<div :class="$style.memberMain">
			<div :class="$style.badgeRow">
				<div :class="$style.badge">{{ i18n.ts._groupChat.owner }}</div>
			</div>
			<MkA :class="$style.memberBody" :to="`${userPage(room.owner)}`">
				<MkUserCardMini :user="room.owner" :withChart="false"/>
			</MkA>
		</div>
	</div>

	<hr v-if="memberships.length > 0">

	<div v-for="membership in memberships" :key="membership.id" :class="$style.memberCard">
		<div :class="$style.memberMain">
			<div :class="$style.badgeRow">
				<div :class="$style.badge">{{ membership.role === 'admin' ? i18n.ts._groupChat.admin : i18n.ts._groupChat.member }}</div>
				<div v-if="membership.isSpeakMuted" :class="[$style.badge, $style.badgeWarn]">{{ i18n.ts._groupChat.muted }}</div>
			</div>

			<MkA :class="$style.memberBody" :to="`${userPage(membership.user!)}`">
				<MkUserCardMini :user="membership.user!" :withChart="false"/>
			</MkA>

			<div v-if="membership.isSpeakMuted" :class="$style.metaText">
				<span v-if="membership.speakMutedUntil">{{ i18n.ts._groupChat.until }}<MkTime :time="membership.speakMutedUntil" mode="detail"/></span>
				<span v-else>{{ i18n.ts._groupChat.forever }}</span>
				<span v-if="membership.speakMuteReason">{{ i18n.ts._groupChat.reason }}{{ membership.speakMuteReason }}</span>
				<span v-if="membership.speakMutedBy">{{ i18n.ts._groupChat.operator }}{{ formatUserName(membership.speakMutedBy) }}</span>
			</div>
		</div>

		<div
			v-if="canWrite && (canManageAdmins || ((canKickMembers || canBanMembers || canMuteMembers) && canManageTargetMembership(membership)))"
			:class="$style.memberActions"
		>
			<MkButton
				v-if="canManageAdmins && membership.role !== 'admin'"
				rounded
				small
				@click="addAdmin(membership)"
			>
				<i class="ti ti-shield-check"></i> {{ i18n.ts._groupChat.promote }}
			</MkButton>
			<MkButton
				v-if="canManageAdmins && membership.role === 'admin'"
				rounded
				small
				@click="removeAdmin(membership)"
			>
				<i class="ti ti-shield-x"></i> {{ i18n.ts._groupChat.demote }}
			</MkButton>
			<MkButton
				v-if="canManageAdmins"
				rounded
				small
				@click="transferOwner(membership)"
			>
				<i class="ti ti-crown"></i> {{ i18n.ts._messageCenter.transferOwner }}
			</MkButton>
			<MkButton
				v-if="canMuteMembers && canManageTargetMembership(membership) && !membership.isSpeakMuted"
				rounded
				small
				@click="muteMember(membership)"
			>
				<i class="ti ti-message-off"></i> {{ i18n.ts._groupChat.mute }}
			</MkButton>
			<MkButton
				v-if="canMuteMembers && canManageTargetMembership(membership) && membership.isSpeakMuted"
				rounded
				small
				@click="unmuteMember(membership)"
			>
				<i class="ti ti-message-circle-2"></i> {{ i18n.ts._groupChat.unmute }}
			</MkButton>
			<MkButton v-if="canKickMembers && canManageTargetMembership(membership)" rounded small danger @click="kickMember(membership)"><i class="ti ti-user-minus"></i> {{ i18n.ts._messageCenter.kickMember }}</MkButton>
			<MkButton v-if="canBanMembers && canManageTargetMembership(membership)" rounded small danger @click="banMember(membership)"><i class="ti ti-ban"></i> {{ i18n.ts._groupChat.ban }}</MkButton>
		</div>
	</div>

	<div v-if="membershipsHasMore" class="_buttons">
		<MkButton rounded :wait="membershipsFetchingMore" @click="loadMoreMemberships"><i class="ti ti-chevron-down"></i> {{ i18n.ts._groupChat.moreMembers }}</MkButton>
	</div>

	<template v-if="canManageJoinRequests">
		<hr>

		<div :class="$style.sectionHeader">{{ i18n.ts._groupChat.requests }}</div>

		<div v-if="joinRequests.length === 0" :class="$style.emptyText">{{ i18n.ts._groupChat.noPending }}</div>

		<div v-for="joinRequest in joinRequests" :key="joinRequest.id" :class="$style.request">
			<div :class="$style.requestBody">
				<MkA :class="$style.requestUser" :to="`${userPage(joinRequest.user)}`">
					<MkUserCardMini :user="joinRequest.user" :withChart="false"/>
				</MkA>
				<small><MkTime :time="joinRequest.createdAt" mode="detail"/></small>
				<div :class="$style.requestMessage">{{ joinRequest.message || i18n.ts._roomDaily.noMessage }}</div>
			</div>

			<div v-if="canWrite" :class="$style.requestActions">
				<MkButton rounded primary :disabled="deciding.has(joinRequest.id) || room.isPaused || room.memberCount >= room.maxMembers" @click="decide(joinRequest, true)"><i class="ti ti-check"></i> {{ i18n.ts._groupChat.approve }}</MkButton>
				<MkButton rounded danger :disabled="deciding.has(joinRequest.id)" @click="decide(joinRequest, false)"><i class="ti ti-x"></i> {{ i18n.ts._groupChat.reject }}</MkButton>
			</div>
		</div>

		<div v-if="joinRequestsHasMore" class="_buttons">
			<MkButton rounded :wait="joinRequestsFetchingMore" @click="loadMoreJoinRequests"><i class="ti ti-chevron-down"></i> {{ i18n.ts._groupChat.moreRequests }}</MkButton>
		</div>
	</template>

	<template v-if="canInvite">
		<hr>

		<div :class="$style.sectionHeader">{{ i18n.ts._groupChat.sent }}</div>

		<div v-if="invitations.length === 0" :class="$style.emptyText">{{ i18n.ts._groupChat.noInvites }}</div>

		<div v-for="invitation in invitations" :key="invitation.id" :class="$style.request">
			<MkA :class="$style.requestBody" :to="`${userPage(invitation.user)}`">
				<MkUserCardMini :user="invitation.user" :withChart="false"/>
			</MkA>
			<div v-if="canWrite" :class="$style.requestActions">
				<MkButton rounded small danger @click="revokeInvitation(invitation)"><i class="ti ti-x"></i> {{ i18n.ts._groupChat.cancel }}</MkButton>
			</div>
		</div>

		<div v-if="invitationsHasMore" class="_buttons">
			<MkButton rounded :wait="invitationsFetchingMore" @click="loadMoreInvitations"><i class="ti ti-chevron-down"></i> {{ i18n.ts._groupChat.moreInvites }}</MkButton>
		</div>
	</template>

	<template v-if="canBanMembers">
		<hr>

		<div :class="$style.sectionHeader">{{ i18n.ts._groupChat.banList }}</div>

		<div v-if="bans.length === 0" :class="$style.emptyText">{{ i18n.ts._groupChat.noBans }}</div>

		<div v-for="ban in bans" :key="ban.id" :class="$style.request">
			<div :class="$style.requestBody">
				<MkA v-if="ban.user" :class="$style.requestUser" :to="`${userPage(ban.user)}`">
					<MkUserCardMini :user="ban.user" :withChart="false"/>
				</MkA>
				<div v-else :class="$style.deletedUser">{{ i18n.ts._groupChat.unavailable }}</div>
				<div :class="$style.metaText">
					<span v-if="ban.createdBy">{{ i18n.ts._groupChat.operator }}{{ formatUserName(ban.createdBy) }}</span>
					<span v-if="ban.expiresAt">{{ i18n.ts._groupChat.expiry }}<MkTime :time="ban.expiresAt" mode="detail"/></span>
					<span v-else>{{ i18n.ts._groupChat.permanent }}</span>
				</div>
				<div v-if="ban.reason" :class="$style.requestMessage">{{ i18n.ts._groupChat.reason }}{{ ban.reason }}</div>
			</div>

			<div v-if="canWrite" :class="$style.requestActions">
				<MkButton rounded small @click="unbanMember(ban)"><i class="ti ti-lock-open"></i> {{ i18n.ts._groupChat.unban }}</MkButton>
			</div>
		</div>

		<div v-if="bansHasMore" class="_buttons">
			<MkButton rounded :wait="bansFetchingMore" @click="loadMoreBans"><i class="ti ti-chevron-down"></i> {{ i18n.ts._groupChat.moreBans }}</MkButton>
		</div>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import MkTime from '@/components/global/MkTime.vue';
import type { ChatCollectionScope } from '@/events.js';
import {
	emitChatHomeInvalidated,
	emitChatRoomCollectionsInvalidated,
	emitChatRoomUpdated,
	removeById,
	updateById,
	upsertById,
} from './state.js';

import { userPage } from '@@/js/user.js';
import { ensureSignin } from '@/i.js';

const $i = ensureSignin();

const props = defineProps<{
	room: Misskey.entities.ChatRoom;
}>();

const emit = defineEmits<{
	(ev: 'inviteUser', onInvited?: (invitation: Misskey.entities.ChatRoomInvitation) => Promise<void> | void): void,
	(ev: 'updated', room: Misskey.entities.ChatRoom): void,
}>();

const canWrite = computed(() => $i.policies.chatAvailability === 'available');
const canInvite = computed(() => props.room.canInvite ?? false);
const canManageAdmins = computed(() => props.room.canManageAdmins ?? false);
const canManageJoinRequests = computed(() => props.room.canManageJoinRequests ?? false);
const canKickMembers = computed(() => props.room.canKickMembers ?? false);
const canBanMembers = computed(() => props.room.canBanMembers ?? false);
const canMuteMembers = computed(() => props.room.canMuteMembers ?? false);

const PAGE_LIMIT = 50;

const memberships = ref<Misskey.entities.ChatRoomMembership[]>([]);
const invitations = ref<Misskey.entities.ChatRoomInvitation[]>([]);
const joinRequests = ref<Misskey.entities.ChatRoomJoinRequest[]>([]);
const bans = ref<Misskey.entities.ChatRoomBan[]>([]);
const membershipsHasMore = ref(false);
const invitationsHasMore = ref(false);
const joinRequestsHasMore = ref(false);
const bansHasMore = ref(false);
const membershipsFetchingMore = ref(false);
const invitationsFetchingMore = ref(false);
const joinRequestsFetchingMore = ref(false);
const bansFetchingMore = ref(false);

function formatUserName(user: Misskey.entities.UserLite) {
	return user.name?.trim() || `@${user.username}`;
}

function canManageTargetMembership(membership: Misskey.entities.ChatRoomMembership) {
	return membership.role !== 'admin' || canManageAdmins.value;
}

function patchRoom(patch: Partial<Misskey.entities.ChatRoom>) {
	emit('updated', {
		...props.room,
		...patch,
	});
	emitChatRoomUpdated(props.room.id, patch);
}

async function refreshRoomState() {
	const updated = await misskeyApi('chat/rooms/show', {
		roomId: props.room.id,
	});
	emit('updated', updated);
}

function getLastId<T extends { id: string }>(items: T[]) {
	return items.length > 0 ? items[items.length - 1].id : undefined;
}

async function fetchMemberships(options?: { append?: boolean }) {
	const result = await misskeyApi('chat/rooms/members', {
		roomId: props.room.id,
		limit: PAGE_LIMIT,
		untilId: options?.append ? getLastId(memberships.value) : undefined,
	});
	memberships.value = options?.append ? [...memberships.value, ...result] : result;
	membershipsHasMore.value = result.length === PAGE_LIMIT;
}

async function fetchInvitations(options?: { append?: boolean }) {
	if (!canInvite.value) {
		invitations.value = [];
		invitationsHasMore.value = false;
		return;
	}

	const result = await misskeyApi('chat/rooms/invitations/outbox', {
		roomId: props.room.id,
		limit: PAGE_LIMIT,
		untilId: options?.append ? getLastId(invitations.value) : undefined,
	});
	invitations.value = options?.append ? [...invitations.value, ...result] : result;
	invitationsHasMore.value = result.length === PAGE_LIMIT;
}

async function fetchJoinRequests(options?: { append?: boolean }) {
	if (!canManageJoinRequests.value) {
		joinRequests.value = [];
		joinRequestsHasMore.value = false;
		return;
	}

	const result = await misskeyApi('chat/rooms/requests/list', {
		roomId: props.room.id,
		limit: PAGE_LIMIT,
		untilId: options?.append ? getLastId(joinRequests.value) : undefined,
	});
	joinRequests.value = options?.append ? [...joinRequests.value, ...result] : result;
	joinRequestsHasMore.value = result.length === PAGE_LIMIT;
}

async function fetchBans(options?: { append?: boolean }) {
	if (!canBanMembers.value) {
		bans.value = [];
		bansHasMore.value = false;
		return;
	}

	const result = await misskeyApi('chat/rooms/bans/list', {
		roomId: props.room.id,
		limit: PAGE_LIMIT,
		untilId: options?.append ? getLastId(bans.value) : undefined,
	});
	bans.value = options?.append ? [...bans.value, ...result] : result;
	bansHasMore.value = result.length === PAGE_LIMIT;
}

async function fetchAll() {
	await Promise.all([
		fetchMemberships(),
		fetchInvitations(),
		fetchJoinRequests(),
		fetchBans(),
	]);
}

async function loadMoreMemberships() {
	if (membershipsFetchingMore.value) return;
	membershipsFetchingMore.value = true;
	try {
		await fetchMemberships({ append: true });
	} finally {
		membershipsFetchingMore.value = false;
	}
}

async function loadMoreInvitations() {
	if (invitationsFetchingMore.value) return;
	invitationsFetchingMore.value = true;
	try {
		await fetchInvitations({ append: true });
	} finally {
		invitationsFetchingMore.value = false;
	}
}

async function loadMoreJoinRequests() {
	if (joinRequestsFetchingMore.value) return;
	joinRequestsFetchingMore.value = true;
	try {
		await fetchJoinRequests({ append: true });
	} finally {
		joinRequestsFetchingMore.value = false;
	}
}

async function loadMoreBans() {
	if (bansFetchingMore.value) return;
	bansFetchingMore.value = true;
	try {
		await fetchBans({ append: true });
	} finally {
		bansFetchingMore.value = false;
	}
}

function invalidateChat(scopes: ChatCollectionScope[], reason: string) {
	emitChatRoomCollectionsInvalidated(props.room.id, scopes);
	emitChatHomeInvalidated({
		reason,
		roomId: props.room.id,
		scopes,
	});
}

function syncAfterMutation(scopes: ChatCollectionScope[], reason: string, tasks: Array<() => Promise<void>>) {
	invalidateChat(scopes, reason);
	void Promise.all([
		refreshRoomState(),
		...tasks.map(task => task()),
	]).catch(() => {
	});
}

watch(() => [props.room.id, canInvite.value, canManageJoinRequests.value, canBanMembers.value] as const, async () => {
	await fetchAll();
}, {
	immediate: true,
});

const deciding = ref(new Set<string>());

async function decide(request: Misskey.entities.ChatRoomJoinRequest, accept: boolean) {
	if (deciding.value.has(request.id)) return;
	deciding.value.add(request.id);
	try {
		if (accept) {
			await acceptJoinRequest(request);
		} else {
			const { canceled } = await os.confirm({ type: 'warning', title: i18n.ts._roomDaily.decline, text: props.room.name + ' · @' + request.user.username, plainText: true });
			if (!canceled && props.room.id === request.roomId) await rejectJoinRequest(request);
		}
	} catch {
		// The dialog already reported the failure. Reconcile decisions from other moderators.
		await fetchJoinRequests();
	} finally {
		deciding.value.delete(request.id);
	}
}

async function acceptJoinRequest(joinRequest: Misskey.entities.ChatRoomJoinRequest) {
	const membership = await os.apiWithDialog('chat/rooms/requests/accept', {
		roomId: props.room.id,
		userId: joinRequest.userId,
		requestId: joinRequest.id,
	}, undefined, {
		'a8844dab-b854-4c8c-ba88-f8eb4a93a71b': {
			title: i18n.ts._groupChat.requests,
			text: i18n.ts._groupChat.full,
		},
	});

	joinRequests.value = removeById(joinRequests.value, joinRequest.id);
	memberships.value = upsertById(memberships.value, membership);
	patchRoom({
		memberCount: props.room.memberCount + 1,
		pendingRequestCount: Math.max((props.room.pendingRequestCount ?? joinRequests.value.length + 1) - 1, 0),
	});

	syncAfterMutation(['members', 'requests', 'counts', 'joiningRooms', 'ownedRooms'], 'join-request-accepted', [
		fetchMemberships,
		fetchJoinRequests,
	]);
}

function inviteUser() {
	emit('inviteUser', async (invitation) => {
		invitations.value = upsertById(invitations.value, invitation);
		void fetchInvitations().catch(() => {
		});
	});
}

async function rejectJoinRequest(joinRequest: Misskey.entities.ChatRoomJoinRequest) {
	await os.apiWithDialog('chat/rooms/requests/reject', {
		roomId: props.room.id,
		userId: joinRequest.userId,
		requestId: joinRequest.id,
	});

	joinRequests.value = removeById(joinRequests.value, joinRequest.id);
	patchRoom({
		pendingRequestCount: Math.max((props.room.pendingRequestCount ?? joinRequests.value.length + 1) - 1, 0),
	});

	syncAfterMutation(['requests', 'counts', 'ownedRooms'], 'join-request-rejected', [
		fetchJoinRequests,
	]);
}

async function revokeInvitation(invitation: Misskey.entities.ChatRoomInvitation) {
	await os.apiWithDialog('chat/rooms/invitations/revoke', {
		invitationId: invitation.id,
	});

	invitations.value = removeById(invitations.value, invitation.id);
	syncAfterMutation(['invitations'], 'room-invitation-revoked', [
		fetchInvitations,
	]);
}

async function promptModerationParams(title: string) {
	const reasonInput = await os.inputText({
		title,
		text: i18n.ts._groupChat.optional,
		maxLength: 1024,
	});
	if (reasonInput.canceled) return null;

	const durationInput = await os.inputText({
		title,
		text: i18n.ts._groupChat.duration,
		placeholder: i18n.ts._groupChat.example,
	});
	if (durationInput.canceled) return null;

	const rawHours = durationInput.result?.trim();
	if (rawHours != null && rawHours !== '') {
		const hours = Number.parseFloat(rawHours);
		if (!Number.isFinite(hours) || hours <= 0) {
			await os.alert({
				type: 'warning',
				text: i18n.ts._groupChat.invalidHours,
			});
			return null;
		}

		return {
			reason: reasonInput.result?.trim() || null,
			expiresAt: Date.now() + (hours * 60 * 60 * 1000),
		};
	}

	return {
		reason: reasonInput.result?.trim() || null,
		expiresAt: null,
	};
}

async function kickMember(membership: Misskey.entities.ChatRoomMembership) {
	const roomId = props.room.id;
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		plainText: true,
		okText: i18n.ts._messageCenter.kickMember,
		text: i18n.tsx._messageCenter.kickMemberConfirm({ name: formatUserName(membership.user!) }),
	});
	if (canceled || props.room.id !== roomId) return;

	await os.apiWithDialog('chat/rooms/members/kick', {
		roomId,
		userId: membership.userId,
	});
	if (props.room.id !== roomId) return;

	memberships.value = removeById(memberships.value, membership.id);
	patchRoom({
		memberCount: Math.max(props.room.memberCount - 1, 0),
	});

	syncAfterMutation(['members', 'counts', 'joiningRooms'], 'room-member-kicked', [
		fetchMemberships,
	]);
}

async function banMember(membership: Misskey.entities.ChatRoomMembership) {
	const moderationParams = await promptModerationParams(i18n.tsx._groupChat.banUser({ name: formatUserName(membership.user!) }));
	if (moderationParams == null) return;

	await os.apiWithDialog('chat/rooms/members/ban', {
		roomId: props.room.id,
		userId: membership.userId,
		reason: moderationParams.reason ?? undefined,
		expiresAt: moderationParams.expiresAt ?? undefined,
	});

	memberships.value = removeById(memberships.value, membership.id);
	patchRoom({
		memberCount: Math.max(props.room.memberCount - 1, 0),
	});

	syncAfterMutation(['members', 'bans', 'counts', 'joiningRooms'], 'room-member-banned', [
		fetchMemberships,
		fetchBans,
	]);
}

async function muteMember(membership: Misskey.entities.ChatRoomMembership) {
	const moderationParams = await promptModerationParams(i18n.tsx._groupChat.muteUser({ name: formatUserName(membership.user!) }));
	if (moderationParams == null) return;

	await os.apiWithDialog('chat/rooms/members/mute', {
		roomId: props.room.id,
		userId: membership.userId,
		reason: moderationParams.reason ?? undefined,
		expiresAt: moderationParams.expiresAt ?? undefined,
	});

	memberships.value = updateById(memberships.value, membership.id, item => ({
		...item,
		isSpeakMuted: true,
		speakMutedUntil: moderationParams.expiresAt != null ? new Date(moderationParams.expiresAt).toISOString() : null,
		speakMuteReason: moderationParams.reason ?? null,
	}));

	syncAfterMutation(['members'], 'room-member-muted', [
		fetchMemberships,
	]);
}

async function unmuteMember(membership: Misskey.entities.ChatRoomMembership) {
	await os.apiWithDialog('chat/rooms/members/unmute', {
		roomId: props.room.id,
		userId: membership.userId,
	});

	memberships.value = updateById(memberships.value, membership.id, item => ({
		...item,
		isSpeakMuted: false,
		speakMutedUntil: null,
		speakMuteReason: null,
	}));

	syncAfterMutation(['members'], 'room-member-unmuted', [
		fetchMemberships,
	]);
}

async function unbanMember(ban: Misskey.entities.ChatRoomBan) {
	await os.apiWithDialog('chat/rooms/members/unban', {
		roomId: props.room.id,
		userId: ban.userId,
	});

	bans.value = removeById(bans.value, ban.id);
	syncAfterMutation(['bans'], 'room-member-unbanned', [
		fetchBans,
	]);
}

async function addAdmin(membership: Misskey.entities.ChatRoomMembership) {
	await os.apiWithDialog('chat/rooms/admins/add', {
		roomId: props.room.id,
		userId: membership.userId,
	});

	memberships.value = updateById(memberships.value, membership.id, item => ({
		...item,
		role: 'admin',
	}));

	syncAfterMutation(['members'], 'room-admin-added', [
		fetchMemberships,
	]);
}

async function removeAdmin(membership: Misskey.entities.ChatRoomMembership) {
	await os.apiWithDialog('chat/rooms/admins/remove', {
		roomId: props.room.id,
		userId: membership.userId,
	});

	memberships.value = updateById(memberships.value, membership.id, item => ({
		...item,
		role: 'member',
	}));

	syncAfterMutation(['members'], 'room-admin-removed', [
		fetchMemberships,
	]);
}

async function transferOwner(membership: Misskey.entities.ChatRoomMembership) {
	const roomId = props.room.id;
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		plainText: true,
		okText: i18n.ts._messageCenter.transferOwner,
		text: i18n.tsx._messageCenter.transferOwnerConfirm({ name: formatUserName(membership.user!) }),
	});
	if (canceled || props.room.id !== roomId) return;

	const updated = await os.apiWithDialog('chat/rooms/transfer-owner', {
		roomId,
		userId: membership.userId,
	});
	if (props.room.id !== roomId) return;

	emit('updated', updated);
	emitChatRoomUpdated(props.room.id, updated);
	syncAfterMutation(['members', 'ownedRooms', 'joiningRooms'], 'room-owner-transferred', [
		fetchAll,
	]);
}
</script>

<style lang="scss" module>
.memberCard {
	display: grid;
	gap: 8px;
	padding: 8px 0 10px;
}

.memberMain {
	display: grid;
	gap: 6px;
	min-width: 0;
}

.memberBody {
	display: block;
	min-width: 0;

	&:hover {
		text-decoration: none;
	}
}
.badgeRow {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.badge {
	padding: 4px 10px;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);
	font-size: 0.85em;
}

.badgeWarn {
	color: var(--MI_THEME-warnText, var(--MI_THEME-warn));
	background: color-mix(in srgb, var(--MI_THEME-warn) 15%, var(--MI_THEME-panel));
}

.metaText {
	display: flex;
	flex-wrap: wrap;
	gap: 10px;
	font-size: 0.9em;
	opacity: 0.78;
}

.memberActions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	justify-content: flex-start;
}

.sectionHeader {
	font-weight: 700;
}

.emptyText {
	opacity: 0.72;
}

.request {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	gap: 12px;
	padding: 12px 0;
}

.requestBody {
	flex: 1 1 220px;
	min-width: 0;
}

.requestUser {
	display: block;
}

.requestMessage {
	margin-top: 8px;
	font-size: 0.9em;
	opacity: 0.82;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.requestActions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	justify-content: flex-end;
}

.deletedUser {
	font-size: 0.95em;
	opacity: 0.72;
}
</style>
