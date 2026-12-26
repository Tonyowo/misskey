/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import type { entities } from 'misskey-js';
import MkA from '@/components/global/MkA.vue';
import SavedTabs from '@/pages/library/saved-tabs.vue';
import RelationTabs from '@/pages/user/relation-tabs.vue';
import { i18n } from '@/i18n.js';

const router = vi.hoisted(() => ({ replaceByPath: vi.fn(), pushByPath: vi.fn() }));
vi.mock('@/router.js', () => ({ useRouter: () => router }));
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/os.js', () => ({}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

test('switching saved sections replaces one history entry and keeps ordinary link shortcuts', async () => {
	const view = render(SavedTabs, { props: { active: 'posts' }, global: { components: { MkA } } });
	const [posts, art, folders] = view.getAllByRole('link');
	expect(posts.getAttribute('aria-current')).toBe('page');
	await fireEvent.click(posts);
	await fireEvent.click(art);
	await fireEvent.click(folders);
	expect(router.replaceByPath.mock.calls).toEqual([['/my/favorites?tab=art'], ['/my/clips']]);
	await fireEvent.click(art, { ctrlKey: true });
	await fireEvent.click(folders, { metaKey: true });
	expect(art.getAttribute('href')).toBe('/my/favorites?tab=art');
	expect(router.replaceByPath).toHaveBeenCalledTimes(2);
	expect(router.pushByPath).not.toHaveBeenCalled();
});

test('relationship tabs stay stable across requests and do not disclose private lists', async () => {
	const user = { id: 'me', username: 'me', host: null, followingCount: 582, followersCount: 1298 } as entities.UserDetailed;
	const view = render(RelationTabs, { props: { user, current: 'following' } });
	const labels = () => view.getAllByRole('button').map(button => button.textContent?.trim());
	const initial = labels();
	expect(initial).toHaveLength(4);
	await fireEvent.click(view.getByText(i18n.ts._communityRelations.mutual));
	expect(router.replaceByPath).toHaveBeenCalledExactlyOnceWith('/@me/following#mutual');
	await view.rerender({ current: 'requests' });
	expect(labels()).toEqual(initial);
	await view.rerender({ current: 'followers', user: { ...user, id: 'other', followingVisibility: 'private', followersVisibility: 'public' } });
	expect(view.queryByRole('button')).toBeNull();
	await view.rerender({ current: 'following' });
	expect(labels()).toEqual([i18n.ts._communityProfile.followers]);
});
