/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
type ChatAvailability = 'available' | 'readonly' | 'unavailable';

type RoomJoinState = {
	isJoined?: boolean;
	joinPolicy: 'public' | 'request_required' | 'invite_only';
	allowJoinRequest?: boolean;
	joinRequestExists?: boolean;
};

export type RoomJoinCta = {
	action: 'join' | 'request' | 'cancel-request' | 'none';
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

	if (room.joinPolicy === 'public') {
		return {
			action: 'join',
			icon: 'ti ti-plus',
			text: i18n.ts._groupChat.join,
			primary: true,
			disabled: chatDisabled,
			notice: chatDisabled ? chatUnavailableNotice : null,
		};
	}

	if (room.joinPolicy === 'request_required' && room.allowJoinRequest) {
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
		text: room.joinPolicy === 'invite_only' ? i18n.ts._groupChat.invitation : i18n.ts._groupChat.closed,
		primary: false,
		disabled: true,
		notice: room.joinPolicy === 'invite_only' ? i18n.ts._groupChat.requiresInvite : i18n.ts._groupChat.notAccepting,
	};
}
