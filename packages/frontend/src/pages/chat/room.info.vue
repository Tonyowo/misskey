<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<div :class="$style.avatarPanel">
		<button
			:disabled="!canEditAvatar"
			:aria-label="canEditAvatar ? i18n.ts._groupChat.setIcon : i18n.ts._groupChat.avatar"
			type="button"
			class="_button"
			:class="[$style.avatarPreview, { [$style.avatarPreviewClickable]: canEditAvatar }]"
			@click="canEditAvatar ? openAvatarMenu($event) : undefined"
		>
			<img v-if="avatarUrl_" :src="avatarUrl_" :class="$style.avatarImage" alt="">
			<div v-else :class="$style.avatarFallback">
				<i class="ti ti-users-group"></i>
			</div>
		</button>
		<div :class="$style.avatarMeta">
			<div :class="$style.avatarTitle">{{ i18n.ts._groupChat.avatar }}</div>
			<div v-if="canEditAvatar" :class="$style.avatarHint">{{ i18n.ts._groupChat.square }}</div>
			<div v-if="canEditAvatar" class="_buttons">
				<MkButton rounded @click="openAvatarMenu">{{ i18n.ts._groupChat.setIcon }}</MkButton>
				<MkButton v-if="avatarFileId_ != null" rounded danger @click="removeAvatar">{{ i18n.ts._groupChat.removeIcon }}</MkButton>
				<MkButton v-if="!isOwner" primary rounded @click="saveAvatar">{{ i18n.ts._groupChat.saveIcon }}</MkButton>
			</div>
		</div>
	</div>

	<p v-if="room.discoverability !== 'public'" class="_caption">
		{{ room.discoverability === 'private' ? i18n.ts._groupChat.privateGroup : i18n.ts._groupChat.linkOnly }}
	</p>
	<template v-if="canWrite && isOwner">
		<MkInput v-model="name_">
			<template #label>{{ i18n.ts.name }}</template>
		</MkInput>

		<MkTextarea v-model="description_">
			<template #label>{{ i18n.ts.description }}</template>
		</MkTextarea>

		<MkInput v-model="maxMembers_" type="number">
			<template #label>{{ i18n.ts._groupChat.limit }}</template>
		</MkInput>

		<MkSwitch v-model="memberCanInvite_">
			<template #label>{{ i18n.ts._groupChat.allowInvite }}</template>
		</MkSwitch>
	</template>
	<dl v-else :class="$style.summary">
		<dt>{{ i18n.ts.name }}</dt><dd>{{ name_ }}</dd>
		<template v-if="description_"><dt>{{ i18n.ts.description }}</dt><dd>{{ description_ }}</dd></template>
		<dt>{{ i18n.ts._groupChat.limit }}</dt><dd>{{ maxMembers_ }}</dd>
		<dt>{{ i18n.ts._groupChat.allowInvite }}</dt><dd>{{ memberCanInvite_ ? i18n.ts.yes : i18n.ts.no }}</dd>
	</dl>

	<div v-if="canWrite && isOwner" :class="$style.permissionGroup">
		<div :class="$style.permissionTitle">{{ i18n.ts._groupChat.permissions }}</div>
		<div :class="$style.permissionHint">{{ i18n.ts._groupChat.ownerRights }}</div>
		<MkSwitch
			v-for="permission in adminPermissionItems"
			:key="permission.value"
			:modelValue="adminPermissions_.includes(permission.value)"
			@update:modelValue="toggleAdminPermission(permission.value, $event)"
		>
			<template #label>{{ permission.label }}</template>
		</MkSwitch>
	</div>

	<MkButton v-if="canWrite && isOwner" primary @click="save">{{ i18n.ts._groupChat.save }}</MkButton>

	<hr v-if="canManageAnnouncement">

	<MkTextarea v-if="canManageAnnouncement" v-model="announcement_" :disabled="savingNotice">
		<template #label>{{ i18n.ts._groupChat.announcement }}</template>
	</MkTextarea>

	<small v-if="canManageAnnouncement" :class="{ _error: announcement_.length > 4096 }">{{ announcement_.length }} / 4096</small>
	<MkButton v-if="canManageAnnouncement" primary :disabled="savingNotice || announcement_.length > 4096 || announcement_.trim() === room.announcement" @click="saveAnnouncement">{{ i18n.ts._groupChat.saveAnnouncement }}</MkButton>

	<hr v-if="canInvite">

	<div v-if="canInvite" class="_gaps">
		<small>{{ i18n.ts._roomModeration.link }}</small>
		<div class="_buttons">
			<MkButton primary @click="createInviteLink"><i class="ti ti-link-plus"></i> {{ i18n.ts._groupChat.createLink }}</MkButton>
		</div>

		<div v-if="inviteLinks.length === 0" style="opacity: 0.7;">{{ i18n.ts._groupChat.noLinks }}</div>

		<div v-for="inviteLink in inviteLinks" :key="inviteLink.id" :class="$style.inviteLink">
			<div :class="$style.inviteLinkBody">
				<div :class="$style.inviteLinkCode">{{ inviteLink.code }}</div>
				<div :class="$style.inviteLinkMeta">
					<span>{{ formatInviteLinkStatus(inviteLink) }}</span>
					<span v-if="inviteLink.maxUses != null">{{ i18n.ts._groupChat.used }} {{ inviteLink.uses }}/{{ inviteLink.maxUses }}</span>
					<span v-else>{{ i18n.tsx._groupChat.usage({ n: inviteLink.uses }) }}</span>
					<span v-if="inviteLink.expiresAt">{{ i18n.ts._groupChat.expires }} <MkTime :time="inviteLink.expiresAt" mode="detail"/></span>
				</div>
			</div>

			<div :class="$style.inviteLinkActions">
				<MkButton rounded small @click="copyInviteLink(inviteLink)"><i class="ti ti-copy"></i> {{ i18n.ts._groupChat.copy }}</MkButton>
				<MkButton
					v-if="inviteLink.revokedAt == null"
					rounded
					small
					danger
					@click="revokeInviteLink(inviteLink)"
				><i class="ti ti-link-off"></i> {{ i18n.ts._groupChat.revoke }}</MkButton>
			</div>
		</div>
	</div>

	<template v-if="canWrite && isOwner">
		<hr>
		<MkButton danger @click="del">{{ i18n.ts._groupChat.deleteGroup }}</MkButton>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { ensureSignin } from '@/i.js';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { useRouter } from '@/router.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { chooseDriveFile, createCroppedImageDriveFileFromImageDriveFile } from '@/utility/drive.js';
import { url } from '@@/js/config.js';
import MkTime from '@/components/global/MkTime.vue';
import {
	emitChatHomeInvalidated,
	emitChatRoomCollectionsInvalidated,
	emitChatRoomUpdated,
} from './state.js';

const router = useRouter();
const $i = ensureSignin();

const props = defineProps<{
	room: Misskey.entities.ChatRoom;
}>();

const emit = defineEmits<{
	(ev: 'updated', room: Misskey.entities.ChatRoom): void;
}>();

const canWrite = computed(() => $i.policies.chatAvailability === 'available');
const isOwner = computed(() => {
	return props.room.ownerId === $i.id;
});
const canEditAvatar = computed(() => canWrite.value && (isOwner.value || props.room.myRole === 'admin'));
const canManageAnnouncement = computed(() => canWrite.value && !!props.room.canManageAnnouncement);
const canInvite = computed(() => canWrite.value && !!props.room.canInvite);

const name_ = ref('');
const description_ = ref('');
const announcement_ = ref('');
const savingNotice = ref(false);
let noticeBase = '';
const avatarFileId_ = ref<string | null>(null);
const avatarUrl_ = ref<string | null>(null);
const maxMembers_ = ref(50);
const memberCanInvite_ = ref(false);
const adminPermissions_ = ref<Misskey.entities.ChatRoom['adminPermissions']>([]);
const inviteLinks = ref<Misskey.entities.ChatRoomInviteLink[]>([]);

const adminPermissionItems: {
	value: Misskey.entities.ChatRoom['adminPermissions'][number];
	label: string;
}[] = [{
	value: 'invite',
	label: i18n.ts._groupChat.invite,
}, {
	value: 'approve',
	label: i18n.ts._groupChat.approveRequests,
}, {
	value: 'kick',
	label: i18n.ts._groupChat.kick,
}, {
	value: 'ban',
	label: i18n.ts._groupChat.banMember,
}, {
	value: 'mute',
	label: i18n.ts._groupChat.muteMember,
}, {
	value: 'announcement',
	label: i18n.ts._groupChat.manageAnnouncement,
}, {
	value: 'pin',
	label: i18n.ts._groupChat.pin,
}];

watch(() => props.room, (room, previous) => {
	if (previous?.id !== room.id || name_.value === previous.name) name_.value = room.name;
	if (previous?.id !== room.id || description_.value === previous.description) description_.value = room.description;
	if (previous?.id !== room.id || announcement_.value === noticeBase || announcement_.value === room.announcement) {
		noticeBase = announcement_.value = room.announcement;
	}
	if (previous?.id !== room.id || avatarFileId_.value === previous.avatarFileId) {
		avatarFileId_.value = room.avatarFileId;
		avatarUrl_.value = room.avatarUrl;
	}
	if (previous?.id !== room.id || maxMembers_.value === previous.maxMembers) maxMembers_.value = room.maxMembers;
	if (previous?.id !== room.id || memberCanInvite_.value === previous.memberCanInvite) memberCanInvite_.value = room.memberCanInvite;
	if (previous?.id !== room.id || adminPermissions_.value.join() === (previous.adminPermissions ?? []).join()) {
		adminPermissions_.value = [...(room.adminPermissions ?? [])];
	}
}, {
	immediate: true,
});

watch(() => [props.room.id, canInvite.value] as const, async ([roomId, canInviteNow]) => {
	if (!canInviteNow) {
		inviteLinks.value = [];
		return;
	}

	inviteLinks.value = await misskeyApi('chat/rooms/invite-links/list', {
		roomId,
		limit: 50,
	});
}, {
	immediate: true,
});

async function save() {
	const updated = await os.apiWithDialog('chat/rooms/update-settings', {
		roomId: props.room.id,
		name: name_.value,
		description: description_.value,
		avatarFileId: avatarFileId_.value,
		memberCanInvite: memberCanInvite_.value,
		adminPermissions: adminPermissions_.value,
		maxMembers: maxMembers_.value,
	});
	emit('updated', updated);
	emitChatRoomUpdated(updated.id, updated);
	emitChatRoomCollectionsInvalidated(updated.id, ['ownedRooms', 'joiningRooms']);
	emitChatHomeInvalidated({
		reason: 'room-settings-updated',
		roomId: updated.id,
		scopes: ['ownedRooms', 'joiningRooms'],
	});
}

async function saveAvatar() {
	const updated = await os.apiWithDialog('chat/rooms/update-settings', {
		roomId: props.room.id,
		avatarFileId: avatarFileId_.value,
	});
	emit('updated', updated);
	emitChatRoomUpdated(updated.id, updated);
	emitChatRoomCollectionsInvalidated(updated.id, ['ownedRooms', 'joiningRooms']);
	emitChatHomeInvalidated({
		reason: 'room-avatar-updated',
		roomId: updated.id,
		scopes: ['ownedRooms', 'joiningRooms'],
	});
}

function applyAvatar(driveFile: Misskey.entities.DriveFile) {
	avatarFileId_.value = driveFile.id;
	avatarUrl_.value = driveFile.thumbnailUrl ?? driveFile.url;
}

async function chooseAvatarFromPc() {
	const files = await os.chooseFileFromPc({ multiple: false });
	const file = files[0];
	if (!file) return;

	let originalOrCropped = file;

	const { canceled } = await os.confirm({
		type: 'question',
		text: i18n.ts.cropImageAsk,
		okText: i18n.ts.cropYes,
		cancelText: i18n.ts.cropNo,
	});

	if (!canceled) {
		const cropped = await os.cropImageFile(file, {
			aspectRatio: 1,
		});
		if (!cropped) return;
		originalOrCropped = cropped;
	}

	const [driveFile] = await os.launchUploader([originalOrCropped], { multiple: false });
	if (driveFile) applyAvatar(driveFile);
}

async function chooseAvatarFromDrive() {
	const files = await chooseDriveFile({ multiple: false });
	const file = files[0];
	if (!file) return;

	const { canceled } = await os.confirm({
		type: 'question',
		text: i18n.ts.cropImageAsk,
		okText: i18n.ts.cropYes,
		cancelText: i18n.ts.cropNo,
	});

	const driveFile = canceled
		? file
		: await createCroppedImageDriveFileFromImageDriveFile(file, {
			aspectRatio: 1,
		});

	if (driveFile) applyAvatar(driveFile);
}

function removeAvatar() {
	avatarFileId_.value = null;
	avatarUrl_.value = null;
}

function openAvatarMenu(ev: PointerEvent) {
	if (!canEditAvatar.value) return;

	os.popupMenu([{
		text: i18n.ts._groupChat.avatar,
		type: 'label',
	}, {
		text: i18n.ts.upload,
		icon: 'ti ti-upload',
		action: () => {
			void chooseAvatarFromPc();
		},
	}, {
		text: i18n.ts.fromDrive,
		icon: 'ti ti-cloud',
		action: () => {
			void chooseAvatarFromDrive();
		},
	}, ...(avatarFileId_.value != null ? [{
		text: i18n.ts._groupChat.removeIcon,
		icon: 'ti ti-trash',
		danger: true,
		action: removeAvatar,
	}] : [])], ev.currentTarget ?? ev.target);
}

function toggleAdminPermission(permission: Misskey.entities.ChatRoom['adminPermissions'][number], enabled: boolean) {
	if (enabled) {
		if (!adminPermissions_.value.includes(permission)) {
			adminPermissions_.value = [...adminPermissions_.value, permission];
		}
		return;
	}

	adminPermissions_.value = adminPermissions_.value.filter(item => item !== permission);
}

async function saveAnnouncement() {
	if (savingNotice.value) return;
	const roomId = props.room.id;
	const announcement = announcement_.value.trim();
	savingNotice.value = true;
	try {
		if (!announcement || noticeBase !== props.room.announcement) {
			const { canceled } = await os.confirm({
				type: 'warning', title: announcement ? i18n.ts._roomDaily.changed : i18n.ts._roomDaily.clearNotice,
				text: props.room.announcement, plainText: true,
			});
			if (canceled || props.room.id !== roomId) return;
		}
		const updated = await os.apiWithDialog('chat/rooms/update-announcement', { roomId, announcement });
		if (props.room.id !== roomId) return;
		noticeBase = announcement_.value = updated.announcement;
		emit('updated', updated);
		emitChatRoomUpdated(updated.id, updated);
	} finally {
		savingNotice.value = false;
	}
}

async function del() {
	const roomId = props.room.id;
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		plainText: true,
		okText: i18n.ts.delete,
		text: i18n.tsx.deleteAreYouSure({ x: props.room.name }),
	});
	if (canceled || props.room.id !== roomId) return;

	await os.apiWithDialog('chat/rooms/delete', {
		roomId,
	});
	emitChatRoomCollectionsInvalidated(roomId, ['ownedRooms', 'joiningRooms']);
	emitChatHomeInvalidated({
		reason: 'room-deleted',
		roomId,
		scopes: ['ownedRooms', 'joiningRooms', 'counts'],
	});
	if (props.room.id === roomId) router.push('/chat');
}

function formatInviteLinkStatus(inviteLink: Misskey.entities.ChatRoomInviteLink) {
	if (inviteLink.revokedAt != null) return i18n.ts._groupChat.revoked;
	if (inviteLink.expiresAt != null && new Date(inviteLink.expiresAt).getTime() <= Date.now()) return i18n.ts._groupChat.expired;
	if (inviteLink.maxUses != null && inviteLink.uses >= inviteLink.maxUses) return i18n.ts._groupChat.usedUp;
	return i18n.ts._groupChat.available;
}

async function createInviteLink() {
	const expiresInDays = await os.inputText({
		title: i18n.ts._groupChat.createLink,
		text: i18n.ts._groupChat.days,
		placeholder: i18n.ts._groupChat.seven,
	});
	if (expiresInDays.canceled) return;

	const maxUsesInput = await os.inputText({
		title: i18n.ts._groupChat.createLink,
		text: i18n.ts._groupChat.uses,
		placeholder: i18n.ts._groupChat.twenty,
	});
	if (maxUsesInput.canceled) return;

	const expiresAtDays = expiresInDays.result ? Number.parseInt(expiresInDays.result, 10) : null;
	const maxUses = maxUsesInput.result ? Number.parseInt(maxUsesInput.result, 10) : null;

	if ((expiresInDays.result && (expiresAtDays == null || !Number.isFinite(expiresAtDays) || expiresAtDays <= 0)) || (maxUsesInput.result && (maxUses == null || !Number.isFinite(maxUses) || maxUses <= 0))) {
		await os.alert({
			type: 'warning',
			text: i18n.ts._groupChat.positive,
		});
		return;
	}

	const inviteLink = await os.apiWithDialog('chat/rooms/invite-links/create', {
		roomId: props.room.id,
		...(expiresAtDays != null ? { expiresAt: Date.now() + (expiresAtDays as number) * 24 * 60 * 60 * 1000 } : {}),
		...(maxUses != null ? { maxUses: maxUses as number } : {}),
	});

	inviteLinks.value.unshift(inviteLink);
}

function copyInviteLink(inviteLink: Misskey.entities.ChatRoomInviteLink) {
	copyToClipboard(`${url}/chat/room/${props.room.id}?inviteCode=${inviteLink.code}`);
}

async function revokeInviteLink(inviteLink: Misskey.entities.ChatRoomInviteLink) {
	await os.apiWithDialog('chat/rooms/invite-links/revoke', {
		inviteLinkId: inviteLink.id,
	});
	inviteLinks.value = inviteLinks.value.map(item => item.id === inviteLink.id ? {
		...item,
		revokedAt: new Date().toISOString(),
	} : item);
}
</script>

<style lang="scss" module>
.summary {
	display: grid;
	grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
	gap: 12px;
	overflow-wrap: anywhere;
	dt { color: var(--MI_THEME-fgTransparentWeak); }
	dd { margin: 0; white-space: pre-wrap; }
}

.avatarPanel {
	display: flex;
	align-items: center;
	gap: 16px;
	padding: 16px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 18px;
}

.avatarPreview {
	width: 88px;
	height: 88px;
	flex-shrink: 0;
	border-radius: 999px;
	overflow: hidden;
	background: color-mix(in srgb, var(--MI_THEME-panel) 72%, var(--MI_THEME-bg) 28%);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 72%, transparent);
}

.avatarPreviewClickable {
	cursor: pointer;
	transition: transform 0.18s ease, border-color 0.18s ease;

	&:hover {
		transform: translateY(-1px);
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 36%, var(--MI_THEME-divider));
	}
}

.avatarImage,
.avatarFallback {
	width: 100%;
	height: 100%;
}

.avatarImage {
	display: block;
	object-fit: cover;
}

.avatarFallback {
	display: grid;
	place-items: center;
	font-size: 2rem;
	color: color-mix(in srgb, var(--MI_THEME-fg) 72%, transparent);
	background:
		radial-gradient(circle at top, color(from var(--MI_THEME-accent) srgb r g b / 0.18), transparent 60%),
		color-mix(in srgb, var(--MI_THEME-panel) 82%, var(--MI_THEME-bg) 18%);
}

.avatarMeta {
	min-width: 0;
	display: grid;
	gap: 6px;
}

.avatarTitle {
	font-size: 1rem;
	font-weight: 700;
}

.avatarHint {
	font-size: 0.9em;
	opacity: 0.75;
}

.membership {
	display: flex;
}

.membershipBody {
	flex: 1;
	min-width: 0;
	margin-right: 8px;

	&:hover {
		text-decoration: none;
	}
}

.inviteLink {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 12px 14px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 16px;
}

.inviteLinkBody {
	flex: 1;
	min-width: 0;
}

.inviteLinkCode {
	font-family: monospace;
	font-size: 1rem;
	font-weight: 700;
}

.inviteLinkMeta {
	display: flex;
	flex-wrap: wrap;
	gap: 10px;
	margin-top: 6px;
	font-size: 0.9em;
	opacity: 0.75;
}

.inviteLinkActions {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	justify-content: flex-end;
}

.permissionGroup {
	display: grid;
	gap: 10px;
	padding: 14px 16px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 16px;
}

.permissionTitle {
	font-weight: 700;
}

.permissionHint {
	font-size: 0.9em;
	opacity: 0.75;
}
</style>
