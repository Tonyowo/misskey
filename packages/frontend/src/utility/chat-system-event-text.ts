/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { lang } from '@@/js/config.js';
import * as Misskey from 'misskey-js';

type UserLike = Pick<Misskey.entities.UserLite, 'username'> & {
	name?: string | null;
};

type ChatSystemEventLike = {
	type: string;
	targetUser?: UserLike | null;
	targetUserId?: string | null;
	expiresAt?: string | null;
	reason?: string | null;
	permissions?: string[] | null;
	messageId?: string | null;
};

type ChatMessageLike = {
	type?: string | null;
	text?: string | null;
	fileId?: string | null;
	file?: { type: string } | null;
	toRoomId?: string | null;
	fromUser?: UserLike | null;
	systemEvent?: ChatSystemEventLike | null;
};

const adminPermissionLabels: Record<string, string> = {
	invite: i18n.ts._groupChat.invite,
	approve: i18n.ts._groupChat.approveRequests,
	kick: i18n.ts._groupChat.kick,
	ban: i18n.ts._groupChat.banMember,
	mute: i18n.ts._groupChat.muteMember,
	announcement: i18n.ts._groupChat.manage,
	pin: i18n.ts._groupChat.pin,
};

function getUserDisplayName(user?: UserLike | null): string {
	if (user == null) return i18n.ts._groupChat.system;
	return user.name?.trim() || `@${user.username}`;
}

function formatDateTime(dateTime: string | null | undefined): string {
	if (dateTime == null) return '';
	const date = new Date(dateTime);
	if (Number.isNaN(date.getTime())) return '';
	return date.toLocaleString(lang, {
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
	});
}

function formatExpiresAt(dateTime: string | null | undefined): string {
	const formatted = formatDateTime(dateTime);
	return formatted ? i18n.tsx._groupChat.end({ time: formatted }) : '';
}

function formatReason(reason: string | null | undefined): string {
	const text = reason?.trim();
	return text ? i18n.tsx._groupChat.why({ text }) : '';
}

function formatAdminPermissions(permissions: string[] | null | undefined): string {
	if (permissions == null || permissions.length === 0) {
		return i18n.ts._groupChat.noPerm;
	}

	return permissions.map(permission => adminPermissionLabels[permission] ?? permission).join(lang.startsWith('en') ? ', ' : '、');
}

export function isSystemChatMessage(message: ChatMessageLike): boolean {
	return message.type === 'system' && message.systemEvent != null;
}

export function formatChatSystemEventText(message: ChatMessageLike): string {
	const systemEvent = message.systemEvent;
	if (message.type !== 'system' || systemEvent == null) {
		return message.text?.trim() ?? '';
	}

	const actor = getUserDisplayName(message.fromUser);
	const target = getUserDisplayName(systemEvent.targetUser);

	switch (systemEvent.type) {
		case 'member_joined':
			return i18n.tsx._groupChat.entered({ actor });
		case 'member_left':
			return i18n.tsx._groupChat.left({ actor });
		case 'invitation_created':
			return systemEvent.targetUserId != null ? i18n.tsx._groupChat.invitedBy({ actor, target }) : i18n.tsx._groupChat.madeLink({ actor });
		case 'join_request_accepted':
			return i18n.tsx._groupChat.approved({ actor, target });
		case 'member_kicked':
			return i18n.tsx._groupChat.removed({ actor, target });
		case 'member_banned':
			return i18n.tsx._groupChat.banEvent({ actor, target, expiry: formatExpiresAt(systemEvent.expiresAt), reason: formatReason(systemEvent.reason) });
		case 'member_unbanned':
			return i18n.tsx._groupChat.unbanEvent({ actor, target });
		case 'member_muted':
			return i18n.tsx._groupChat.muteEvent({ actor, target, expiry: formatExpiresAt(systemEvent.expiresAt), reason: formatReason(systemEvent.reason) });
		case 'member_unmuted':
			return i18n.tsx._groupChat.unmuteEvent({ actor, target });
		case 'member_promoted':
			return i18n.tsx._groupChat.promoted({ actor, target });
		case 'member_demoted':
			return i18n.tsx._groupChat.demoted({ actor, target });
		case 'owner_transferred':
			return i18n.tsx._groupChat.transfer({ actor, target });
		case 'announcement_updated':
			return i18n.tsx._groupChat.updated({ actor });
		case 'message_pinned':
			return i18n.tsx._groupChat.pinned({ actor });
		case 'message_unpinned':
			return i18n.tsx._groupChat.unpinned({ actor });
		case 'admin_permissions_updated':
			return i18n.tsx._groupChat.changed({ actor, permissions: formatAdminPermissions(systemEvent.permissions) });
		default:
			return i18n.tsx._groupChat.status({ actor });
	}
}

export function formatChatMessagePreviewText(message: ChatMessageLike): string {
	if (isSystemChatMessage(message)) {
		return formatChatSystemEventText(message);
	}

	const text = message.text?.trim();
	if (message.file?.type.startsWith('image/')) return text ? `[${i18n.ts.image}] ${text}` : i18n.ts.image;
	if (text) return text;
	if (message.fileId != null) return i18n.ts._groupChat.file;
	return i18n.ts._groupChat.empty;
}

export function shouldShowChatHistorySenderSubline(message: ChatMessageLike): boolean {
	return message.toRoomId != null && message.fromUser != null && !isSystemChatMessage(message);
}
