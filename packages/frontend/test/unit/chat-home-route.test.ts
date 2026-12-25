/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	availableChatHomeTab,
	buildChatHomeQuery,
	parseChatHomeFilter,
	parseChatHomeFocus,
	parseChatHomeTab,
	parseCategory,
	primaryChatTab,
} from '@/pages/chat/home.route.js';

describe('chat home route helpers', () => {
	test('parses only known tab values', () => {
		expect(parseChatHomeTab('groups')).toBe('groups');
		expect(parseChatHomeTab('directNotes')).toBe('directNotes');
		expect(parseChatHomeTab('invalid')).toBe('conversation');
		expect(parseChatHomeTab(undefined)).toBe('conversation');
	});

	test('allows interactions and direct posts when chat is disabled', () => {
		expect(availableChatHomeTab('groups', false)).toBe('interactions');
		expect(availableChatHomeTab(undefined, false)).toBe('interactions');
		expect(availableChatHomeTab('directNotes', false)).toBe('directNotes');
		expect(availableChatHomeTab('interactions', true)).toBe('interactions');
		expect(buildChatHomeQuery({ tab: 'interactions', filter: 'unread', q: 'test', focus: 'approvals' })).toEqual({
			tab: 'interactions', filter: 'unread', q: 'test',
		});
	});

	test('parses only known filter values', () => {
		expect(parseChatHomeFilter('unread')).toBe('unread');
		expect(parseChatHomeFilter('direct')).toBe('direct');
		expect(parseChatHomeFilter('wat')).toBe('all');
	});

	test('parses only known focus values', () => {
		expect(parseChatHomeFocus('approvals')).toBe('approvals');
		expect(parseChatHomeFocus('discover')).toBe('discover');
		expect(buildChatHomeQuery({ tab: 'groups', filter: 'group', q: '', focus: 'discover' })).toEqual({ tab: 'groups', filter: 'group', focus: 'discover' });
		expect(parseChatHomeFocus('unknown')).toBeNull();
	});

	test('omits default query params when building a chat home url', () => {
		expect(buildChatHomeQuery({
			tab: 'conversation',
			filter: 'all',
			q: '',
			focus: null,
		})).toEqual({});
	});

	test('keeps non-default query params when building a chat home url', () => {
		expect(buildChatHomeQuery({
			tab: 'groups',
			filter: 'unread',
			q: '  wow cool  ',
			focus: 'approvals',
		})).toEqual({
			tab: 'groups',
			filter: 'unread',
			q: 'wow cool',
			focus: 'approvals',
		});
	});

	test('drops focus when the current tab is not groups', () => {
		expect(buildChatHomeQuery({
			tab: 'conversation',
			filter: 'all',
			q: '',
			focus: 'requests',
		})).toEqual({});
	});
	test('preserves private-note URLs without group-only focus', () => {
		expect(buildChatHomeQuery({ tab: 'directNotes', filter: 'all', q: '', focus: 'approvals' })).toEqual({ tab: 'directNotes' });
	});

	test('maps secondary destinations to a stable primary tab and isolates activity filters', () => {
		expect(primaryChatTab('groups')).toBe('conversation');
		expect(primaryChatTab('directNotes')).toBe('interactions');
		expect(parseCategory('invalid')).toBe('interactions');
		expect(parseCategory('comments')).toBe('comments');
		expect(buildChatHomeQuery({ tab: 'groups', focus: 'approvals', filter: 'all', category: 'comments', q: '' })).toEqual({ tab: 'groups', focus: 'approvals' });
	});
});
