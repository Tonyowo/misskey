/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import { nextTick } from 'vue';
import DiscussionUpdates from '@/pages/discussion-updates.vue';

const { api, events } = vi.hoisted(() => ({
	api: vi.fn(),
	events: new Map<string, (...args: unknown[]) => void>(),
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/events.js', () => ({ useGlobalEvent: (key: string, handler: (...args: unknown[]) => void) => events.set(key, handler) }));
vi.mock('@/composables/use-event-visibility.js', () => ({ useEventVisibility: () => () => true }));
vi.mock('@/utility/get-note-summary.js', () => ({ getNoteSummary: () => 'summary' }));

test.each([
	['discussionRead', ['root', 'b'], false],
	['discussionRead', ['root', 'a'], true],
	['noteDeleted', ['b'], false],
	['noteUpdated', [{ id: 'root' }], false],
	['noteDeleted', ['thread'], false],
] as const)('a late topic response respects %s %j', async (event, args, visible) => {
	api.mockResolvedValueOnce([{ note: { id: 'root', user: {}, tags: ['film'] }, commentId: 'b', threadId: 'thread' }]);
	const view = render(DiscussionUpdates, {
		props: { tags: ['film'] },
		global: { stubs: { MkAvatar: true, MkUserName: true, MkA: { template: '<div><slot/></div>' }, MkError: true } },
	});
	events.get(event)?.(...args);
	await Promise.resolve();
	await nextTick();
	expect(!!view.queryByText('summary')).toBe(visible);
	cleanup();
});
