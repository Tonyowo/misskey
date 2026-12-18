/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { availableBasicTimelines, resolveTimelineSource } from '@/timelines.js';
import { canSearchNonLocalNotes } from '@/utility/check-permissions.js';

const state = await vi.hoisted(async () => {
	const { reactive } = await import('vue');
	return reactive({
		instance: { federation: 'none', policies: { ltlAvailable: true, gtlAvailable: true }, noteSearchableScope: 'global' },
		member: { policies: { ltlAvailable: true, gtlAvailable: true } } as { policies: { ltlAvailable: boolean; gtlAvailable: boolean } } | null,
	});
});
vi.mock('@/instance.js', () => ({ instance: state.instance }));
vi.mock('@/i.js', () => ({ get $i() { return state.member; } }));

test('local mode overrides remote capabilities without overriding local permissions', () => {
	expect(availableBasicTimelines()).toEqual(['home', 'local']);
	expect(resolveTimelineSource('global')).toBe('local');
	expect(resolveTimelineSource('social')).toBe('home');
	expect(resolveTimelineSource('list:123')).toBe('list:123');
	expect(resolveTimelineSource('antenna')).toBe('antenna');
	state.member!.policies.ltlAvailable = false;
	expect(resolveTimelineSource('global')).toBe('home');
	state.member!.policies.ltlAvailable = true;
	expect(canSearchNonLocalNotes.value).toBe(false);
	for (const mode of ['specified', 'all']) {
		state.instance.federation = mode;
		expect(resolveTimelineSource('global')).toBe('global');
		expect(resolveTimelineSource('social')).toBe('social');
		expect(availableBasicTimelines()).toEqual(['home', 'local', 'social', 'global']);
		expect(canSearchNonLocalNotes.value).toBe(true);
	}
	state.instance.noteSearchableScope = 'local';
	expect(canSearchNonLocalNotes.value).toBe(false);
	state.member = null;
	expect(availableBasicTimelines()).toEqual(['local', 'global']);
	state.instance.federation = 'none';
	expect(availableBasicTimelines()).toEqual(['local']);
	state.instance.policies.ltlAvailable = false;
	expect(availableBasicTimelines()).toEqual([]);
});

test('does not redirect qualified remote mentions to a local namesake', async () => {
	const { isLocalLookup } = await import('@/utility/local-lookup.js');
	const { host } = await import('@@/js/config.js');
	for (const name of ['alice', '@alice', '@alice@' + host, 'acct:alice@' + host, 'https://' + host + '/@alice']) {
		expect(isLocalLookup(name)).toBe(true);
	}
	for (const name of ['@alice@elsewhere.example', 'alice@@other.example', 'https://' + host + '.elsewhere.example/', 'https://elsewhere.example/@alice', 'https://']) {
		expect(isLocalLookup(name)).toBe(false);
	}
});
