/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import type { entities } from 'misskey-js';
import MyShortcuts from '@/pages/my.vue';

const { update } = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: update }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', notesCount: 1, followersCount: 2, followingCount: 3 } }));

function show(id: string) {
	return render(MyShortcuts, {
		props: { user: { id, notesCount: 7, followersCount: 2, followingCount: 3 } as entities.UserDetailed },
		global: { stubs: { MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' } } },
	});
}

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe('private profile shortcuts', () => {
	test('uses the loaded profile for counts and keeps only private shortcuts', () => {
		const { container } = show('me');
		expect(Array.from(container.querySelectorAll('a'), a => a.getAttribute('href'))).toEqual(['/my/favorites', '/my/activity?tab=history', '/my/drafts']);
		expect(update).toHaveBeenCalledExactlyOnceWith({ notesCount: 7, followersCount: 2, followingCount: 3 });
	});

	test('never shows private links or copies counts from another profile', () => {
		expect(show('other').container.querySelector('nav')).toBeNull();
		expect(update).not.toHaveBeenCalled();
	});
});
