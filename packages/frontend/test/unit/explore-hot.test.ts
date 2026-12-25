/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import ExploreHot from '@/pages/explore.hot.vue';
import { recommendationFeedback } from '@/utility/recommendation-feedback.js';

vi.mock('@/os.js', () => ({}));
vi.mock('@/composables/use-discovery-exposure.js', () => ({ recentDiscovery: () => new Set(['seen']) }));
const api = vi.hoisted(() => vi.fn());
vi.mock('@/pages/gallery/discovery.vue', () => ({ default: { props: ['period'], template: '<div data-testid="art" :data-period="period"/>' } }));
vi.mock('@/i.js', () => ({ $i: { id: 'reader' } }));
vi.mock('@/composables/use-note.js', () => ({ checkNoteWordMute: () => false }));
vi.mock('@/utility/temporary-hide.js', () => ({ hideList: () => null, matchHiddenNote: () => null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/components/MkNote.vue', () => ({ default: { props: ['note'], template: '<div>{{ note.id }}</div>' } }));

function show() {
	return render(ExploreHot, {
		props: { refresh: 0 },
		global: { stubs: { MkLoading: true, MkError: true, MkResult: true, MkA: true } },
	});
}

afterEach(() => {
	cleanup();
	api.mockReset();
});

test('mixes both lists, deduplicates and prioritizes subscriptions over viewed posts', async () => {
	api.mockResolvedValueOnce([{ id: 'new' }, { id: 'seen' }])
		.mockResolvedValueOnce([{ id: 'seen' }, { id: 'new' }, { id: 'music', tags: ['music'] }])
		.mockResolvedValueOnce({ music: 'music' });
	const view = show();
	await view.findByText('new');
	expect(view.getAllByText('seen')).toHaveLength(1);
	expect(view.container.textContent).toBe('musicnewseen');
});

test('a failed source does not drop the other one, refresh can recover', async () => {
	api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([{ id: 'daily' }]).mockResolvedValueOnce({});
	const view = show();
	await view.findByText('daily');
	api.mockResolvedValueOnce([{ id: 'new' }]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({});
	await view.rerender({ refresh: 1 });
	await view.findByText('new');
	expect(view.emitted().busy?.at(-1)).toEqual([false]);
});

test.each([true, false])('respects the shared opt-out and exclusions (%s)', async personal => {
	localStorage.setItem('topicPicks:reader', JSON.stringify({ personal, hidden: ['skip'] }));
	try {
		api.mockResolvedValueOnce([{ id: 'seen' }, { id: 'hidden', tags: ['skip'] }, { id: 'fresh' }])
			.mockResolvedValueOnce([{ id: 'mine', userId: 'reader' }]).mockResolvedValueOnce({});
		const view = show();
		await view.findByText('fresh');
		expect(api.mock.calls[0][1].personalize).toBe(personal);
		expect(api).toHaveBeenCalledTimes(personal ? 3 : 2);
		expect(view.container.textContent).toBe(personal ? 'freshseen' : 'seenfresh');
	} finally {
		localStorage.removeItem('topicPicks:reader');
	}
});

test('negative feedback is reversible, account-scoped and expires', () => {
	vi.useFakeTimers();
	const feedback = recommendationFeedback('test');
	try {
		const undo = feedback.add('post', 'movie');
		expect(recommendationFeedback('other').items.value).toEqual([]);
		expect(recommendationFeedback('test').items.value).toHaveLength(1);
		undo();
		expect(feedback.items.value).toEqual([]);
		feedback.add('next');
		vi.advanceTimersByTime(7 * 86400000);
		feedback.refresh();
		expect(feedback.items.value).toEqual([]);
	} finally {
		feedback.reset();
		vi.useRealTimers();
	}
});

test('subscribed posts supplement a sparse feed without exposing restricted or stale posts', async () => {
	const post = { id: 'fresh', tags: ['film'], visibility: 'public', createdAt: new Date().toISOString() };
	api.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce({ film: 'film' })
		.mockResolvedValueOnce([post, { ...post, id: 'old', createdAt: '2000-01-01' },
			{ ...post, id: 'private', visibility: 'followers' }, { ...post, id: 'spoiler', tags: ['film_ep2'] },
			{ ...post, id: 'cw', cw: 'warning' }, { ...post, id: 'sensitive', files: [{ isSensitive: true }] }]);
	const view = show();
	await view.findByText('fresh');
	expect(view.container.textContent).toBe('fresh');
	expect(api.mock.calls[3][1]).toMatchObject({ query: [['film']], discovery: true });
});
