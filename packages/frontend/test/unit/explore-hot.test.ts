/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import ExploreHot from '@/pages/explore.hot.vue';
import { i18n } from '@/i18n.js';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/pages/gallery/discovery.vue', () => ({ default: { props: ['period'], template: '<div data-testid="art" :data-period="period"/>' } }));
vi.mock('@/i.js', () => ({ $i: { id: 'reader' } }));
vi.mock('@/composables/use-note.js', () => ({ checkNoteWordMute: () => false }));
vi.mock('@/utility/temporary-hide.js', () => ({ hideList: () => null, matchHiddenNote: () => null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/components/MkNote.vue', () => ({ default: { props: ['note'], template: '<div>{{ note.id }}</div>' } }));

function show() {
	return render(ExploreHot, {
		props: { week: false },
		global: { stubs: { MkLoading: true, MkError: true, MkResult: true, MkA: true } },
	});
}

afterEach(() => {
	cleanup();
	api.mockReset();
});

test('labels the weekly preview separately and opens the full chart on demand', async () => {
	api.mockResolvedValueOnce([{ id: 'weekly' }, { id: 'new' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'weekly' }]);
	const view = show();
	await view.findByText('weekly');
	expect(view.getByRole('status').textContent).toContain(i18n.ts._communityGrowth.weekRange);
	expect(view.getByText('new')).toBeTruthy();
	expect(api.mock.calls[2][1]).toEqual({ period: 'week', limit: 3 });
	await fireEvent.click(view.getByRole('status').querySelector('button')!);
	expect(view.emitted().change).toEqual([[true]]);
});

test('does not fetch a weekly preview for populated day charts', async () => {
	api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([{ id: 'daily' }]);
	const view = show();
	await view.findByText('daily');
	expect(view.queryByRole('status')).toBeNull();
	expect(api).toHaveBeenCalledTimes(2);
});

test.each([true, false])('history and interest opt-in are scoped to the current user (%s)', async personal => {
	localStorage.setItem('topicPicks:reader', JSON.stringify({ personal, hidden: ['skip'] }));
	localStorage.setItem('communityHistory:reader:views', JSON.stringify({ enabled: true, items: [{ value: 'read', time: Date.now() }] }));
	try {
		api.mockResolvedValueOnce([{ id: 'read' }, { id: 'hidden', tags: ['skip'] }, { id: 'fresh' }]).mockResolvedValueOnce([{ id: 'daily' }]);
		const view = show();
		await view.findByText('fresh');
		expect(api.mock.calls[0][1]).toEqual({ discussions: true, personalize: personal, limit: 8 });
		expect(view.queryByText('hidden')).toBeNull();
		expect(Boolean(view.queryByText('read'))).toBe(!personal);
	} finally {
		localStorage.removeItem('topicPicks:reader');
		localStorage.removeItem('communityHistory:reader:views');
	}
});

test('header refresh reloads the selected chart and updates the art period', async () => {
	api.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'daily' }]).mockResolvedValueOnce([{ id: 'weekly' }]).mockResolvedValueOnce([{ id: 'updated' }]);
	const view = show();
	await view.findByText('daily');
	await view.rerender({ week: true });
	await view.findByText('weekly');
	expect(view.getByTestId('art').getAttribute('data-period')).toBe('week');
	await view.rerender({ week: true, refresh: 1 });
	await view.findByText('updated');
	expect(api.mock.calls.at(-1)?.[1]).toEqual({ period: 'week', limit: 50 });
	expect(view.emitted().busy?.at(-1)).toEqual([false]);
});
