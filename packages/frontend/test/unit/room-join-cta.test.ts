/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { i18n } from '@/i18n.js';
import { getRoomJoinCta, parseRoomLink } from '@/pages/chat/room-join-cta.js';

describe('getRoomJoinCta', () => {
	test('requires approval even for legacy public rooms', () => {
		expect(getRoomJoinCta({
			joinPolicy: 'public',
			allowJoinRequest: true,
			joinRequestExists: false,
		}, 'available')).toMatchObject({
			action: 'request',
			text: i18n.ts._groupChat.request,
			primary: true,
			disabled: false,
			notice: null,
		});
	});

	test('shows request action for request-required rooms', () => {
		expect(getRoomJoinCta({
			joinPolicy: 'request_required',
			allowJoinRequest: true,
			joinRequestExists: false,
		}, 'available')).toMatchObject({
			action: 'request',
			text: i18n.ts._groupChat.request,
			primary: true,
			disabled: false,
			notice: null,
		});
	});

	test('shows cancel only when a request exists', () => {
		expect(getRoomJoinCta({
			joinPolicy: 'invite_only',
			allowJoinRequest: false,
			joinRequestExists: true,
		}, 'available')).toMatchObject({
			action: 'cancel-request',
			text: i18n.ts._groupChat.cancelRequest,
			disabled: false,
			notice: i18n.ts._groupChat.reviewing,
		});
	});

	test('does not show cancel for invite-only rooms without a request', () => {
		expect(getRoomJoinCta({
			joinPolicy: 'invite_only',
			allowJoinRequest: true,
			joinRequestExists: false,
		}, 'available')).toMatchObject({
			action: 'none',
			text: i18n.ts._groupChat.closed,
			disabled: true,
			notice: i18n.ts._groupChat.notAccepting,
		});
	});

	test('does not show request when join requests are disabled', () => {
		expect(getRoomJoinCta({
			joinPolicy: 'request_required',
			allowJoinRequest: false,
			joinRequestExists: false,
		}, 'available')).toMatchObject({
			action: 'none',
			text: i18n.ts._groupChat.closed,
			disabled: true,
			notice: i18n.ts._groupChat.notAccepting,
		});
	});

	test('disables join actions when chat is readonly', () => {
		expect(getRoomJoinCta({
			joinPolicy: 'public',
			allowJoinRequest: true,
			joinRequestExists: false,
		}, 'readonly')).toMatchObject({
			action: 'request',
			disabled: true,
			notice: i18n.ts._groupChat.readOnly,
		});
	});
});

test('only explicit invitations enable acceptance and capacity still applies', () => {
	const room = { joinPolicy: 'request_required', invitationExists: true } as const;
	expect(getRoomJoinCta(room, 'available')).toMatchObject({ action: 'accept', disabled: false });
	expect(getRoomJoinCta(room, 'readonly').disabled).toBe(true);
	expect(getRoomJoinCta({ ...room, isPaused: true }, 'available').action).toBe('none');
	const full = { ...room, memberCount: 4, maxMembers: 4 };
	expect(getRoomJoinCta(full, 'available').action).toBe('none');
	expect(getRoomJoinCta({ ...full, joinRequestExists: true }, 'available').action).toBe('cancel-request');
});

test('accepts local group links with or without a code and rejects unrelated links', () => {
	const site = 'https://example.test';
	expect(parseRoomLink('/chat/room/abc', site)).toEqual({ roomId: 'abc', inviteCode: null });
	expect(parseRoomLink(site + '/chat/room/abc?inviteCode=def', site)?.inviteCode).toBe('def');
	for (const path of ['https://other.test/chat/room/abc', '/chat/room/abc/settings', '/chat/room/abc?inviteCode=', '/chat/room/%2f']) {
		expect(parseRoomLink(path, site)).toBeNull();
	}
});
