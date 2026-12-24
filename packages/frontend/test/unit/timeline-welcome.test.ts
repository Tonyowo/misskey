/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { nextTick, ref } from 'vue';
import Welcome from '@/pages/timeline.welcome.vue';
import { globalEvents } from '@/events.js';
import { i18n } from '@/i18n.js';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/temporary-hide.js', () => ({ hideList: () => null, matchHiddenNote: () => false }));
vi.mock('@/composables/use-note.js', () => ({ checkNoteWordMute: (note: { id: string }) => note.id === 'muted' }));
vi.mock('@/composables/use-topic-subscriptions.js', () => ({
	useTopicSubscriptions: () => ({ topics: ref(['anime', 'skip']), loading: ref(false) }),
}));
vi.mock('@/components/MkNote.vue', () => ({ default: { props: ['note'], template: '<div>{{ note.id }}</div>' } }));
vi.mock('@/components/MkCreatorRow.vue', () => ({ default: { template: '<div>creator</div>' } }));

function show(sidebar = true) {
	return render(Welcome, {
		global: {
			provide: { communitySidebarSearch: ref(sidebar) },
			stubs: { XArt: true, MkA: { template: '<a><slot/></a>' }, MkLoading: true },
		},
	});
}

afterEach(() => {
	cleanup();
	api.mockReset();
	localStorage.removeItem('topicPicks:me');
});

test('keeps the desktop sidebar as the sole people list and respects exclusions', async () => {
	localStorage.setItem('topicPicks:me', JSON.stringify({ hidden: ['skip'] }));
	api.mockResolvedValueOnce([
		{ id: 'mine', userId: 'me' }, { id: 'hidden', tags: ['skip'] }, { id: 'muted' },
		{ id: 'fresh', userId: 'bob' }, { id: 'other', userId: 'alice' },
	]);
	const view = show();
	await view.findByText('fresh');
	expect(api).toHaveBeenCalledTimes(1);
	expect(view.getByText('#anime')).toBeTruthy();
	for (const text of ['#skip', 'mine', 'hidden', 'muted']) expect(view.queryByText(text)).toBeNull();
	globalEvents.emit('authorExcluded', 'bob');
	globalEvents.emit('noteDeleted', 'other');
	await nextTick();
	expect(view.queryByText('fresh')).toBeNull();
	expect(view.queryByText('other')).toBeNull();
});

test('mobile can retry discussions independently without sending opted-out interests', async () => {
	localStorage.setItem('topicPicks:me', JSON.stringify({ personal: false }));
	api.mockResolvedValueOnce([{ user: { id: 'author' } }]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([{ id: 'recent' }]);
	const view = show(false);
	await view.findByText('creator');
	expect(view.queryByText('#anime')).toBeNull();
	expect(api.mock.calls[0][1].interests).toEqual([]);
	expect(api.mock.calls[1][1].personalize).toBe(false);
	await fireEvent.click(view.getByRole('button'));
	await view.findByText('recent');
	expect(view.getByText(i18n.ts._communityLayout.discussions)).toBeTruthy();
});
