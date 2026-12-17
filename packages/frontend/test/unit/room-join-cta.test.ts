/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { i18n } from '@/i18n.js';
import { getRoomJoinCta } from '@/pages/chat/room-join-cta.js';

describe('getRoomJoinCta', () => {
	test('shows direct join for public rooms', () => {
		expect(getRoomJoinCta({
			joinPolicy: 'public',
			allowJoinRequest: true,
			joinRequestExists: false,
		}, 'available')).toMatchObject({
			action: 'join',
			text: i18n.ts._groupChat.join,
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
			text: i18n.ts._groupChat.invitation,
			disabled: true,
			notice: i18n.ts._groupChat.requiresInvite,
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
			action: 'join',
			disabled: true,
			notice: i18n.ts._groupChat.readOnly,
		});
	});
});
