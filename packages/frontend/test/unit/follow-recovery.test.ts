/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/vue';
import { nextTick } from 'vue';
import { userDetailed } from '../../.storybook/fakes.js';
import MkFollowButton from '@/components/MkFollowButton.vue';
import { i18n } from '@/i18n.js';

const { api, login } = vi.hoisted(() => ({ api: vi.fn(), login: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'viewer', followingCount: 0 } }));
vi.mock('@/utility/please-login.js', () => ({ pleaseLogin: login }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'none' } }));
vi.mock('@/os.js', () => ({ confirm: async () => ({ canceled: false }), alert: vi.fn() }));
vi.mock('@/stream.js', () => ({ useStream: () => ({ useChannel: () => ({ on: vi.fn(), dispose: vi.fn() }) }) }));

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

const user = { ...userDetailed('one', 'user', null), isFollowing: false, hasPendingFollowRequestFromYou: false };
const global = { stubs: { MkLoading: true } };

test('rapid clicks start one follow action and a replaced target cancels the pending action', async () => {
	const deferred = Promise.withResolvers<boolean>();
	login.mockReturnValue(deferred.promise);
	const view = render(MkFollowButton, { props: { user }, global });
	const button = view.getByRole('button');
	button.click();
	button.click();
	expect(login).toHaveBeenCalledOnce();
	await view.rerender({ user: { ...user, id: 'two' } });
	deferred.resolve(true);
	await nextTick();
	expect(api).not.toHaveBeenCalled();
});

test('an unknown relationship only retries the read, never a follow', async () => {
	api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ isFollowing: true });
	const view = render(MkFollowButton, { props: { user: { ...user, isFollowing: undefined }, full: true }, global });
	await view.findByRole('button', { name: i18n.ts.retry });
	window.dispatchEvent(new Event('online'));
	await waitFor(() => expect(view.getByText(i18n.ts.youFollowing)).toBeTruthy());
	expect(api.mock.calls.map(call => call[0])).toEqual(['users/relation', 'users/relation']);
});
