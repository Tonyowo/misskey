/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
type ChatAvailability = 'available' | 'readonly' | 'unavailable';

type Capacity = { isPaused?: boolean; memberCount?: number; maxMembers?: number };

export function roomJoinBlock(room: Capacity): string | null {
	if (room.isPaused) return i18n.ts._roomModeration.paused;
	if (room.memberCount != null && room.maxMembers != null && room.memberCount >= room.maxMembers) return i18n.ts._roomDaily.full;
	return null;
}

export function parseRoomLink(input: string, site: string) {
	try {
		const parsed = new URL(input, site);
		if (parsed.origin !== new URL(site).origin || parsed.username || parsed.password) return null;
		const match = parsed.pathname.match(/^\/chat\/room\/([A-Za-z0-9_-]+)\/?$/);
		const inviteCode = parsed.searchParams.get('inviteCode');
		if (!match || (inviteCode != null && (!inviteCode.trim() || inviteCode.length > 64))) return null;
		return { roomId: match[1], inviteCode };
	} catch {
		return null;
	}
}

type RoomJoinState = Capacity & {
	invitationExists?: boolean;
	isJoined?: boolean;
	joinPolicy: 'public' | 'request_required' | 'invite_only';
	allowJoinRequest?: boolean;
	joinRequestExists?: boolean;
};

export type RoomJoinCta = {
	action: 'accept' | 'request' | 'cancel-request' | 'none';
	icon: string;
	text: string;
	primary: boolean;
	disabled: boolean;
	notice: string | null;
};

export function getRoomJoinCta(room: RoomJoinState, chatAvailability: ChatAvailability): RoomJoinCta {
	const chatDisabled = chatAvailability !== 'available';
	const chatUnavailableNotice = chatAvailability === 'readonly'
		? i18n.ts._groupChat.readOnly
		: i18n.ts._groupChat.disabled;

	if (room.isJoined) {
		return {
			action: 'none',
			icon: 'ti ti-check',
			text: i18n.ts._groupChat.joined,
			primary: false,
			disabled: true,
			notice: null,
		};
	}

	const blocked = roomJoinBlock(room);
	if (room.invitationExists && !blocked && !(chatDisabled && room.joinRequestExists)) {
		return {
			action: 'accept',
			icon: 'ti ti-user-plus',
			text: i18n.ts._groupChat.accept,
			primary: true,
			disabled: chatDisabled,
			notice: chatDisabled ? chatUnavailableNotice : null,
		};
	}

	if (room.joinRequestExists) {
		return {
			action: 'cancel-request',
			icon: 'ti ti-x',
			text: i18n.ts._groupChat.cancelRequest,
			primary: false,
			disabled: false,
			notice: i18n.ts._groupChat.reviewing,
		};
	}

	if (blocked) {
		return { action: 'none', icon: 'ti ti-lock', text: blocked, primary: false, disabled: true, notice: blocked };
	}

	if (room.joinPolicy !== 'invite_only' && room.allowJoinRequest) {
		return {
			action: 'request',
			icon: 'ti ti-user-plus',
			text: i18n.ts._groupChat.request,
			primary: true,
			disabled: chatDisabled,
			notice: chatDisabled ? chatUnavailableNotice : null,
		};
	}

	return {
		action: 'none',
		icon: 'ti ti-lock',
		text: i18n.ts._groupChat.closed,
		primary: false,
		disabled: true,
		notice: i18n.ts._groupChat.notAccepting,
	};
}
