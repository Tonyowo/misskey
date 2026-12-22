/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { reactive } from 'vue';
import { preferState } from '../setup.unit.js';
import My from '@/pages/my.vue';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';

const { fetchProfile, update } = vi.hoisted(() => ({
	fetchProfile: vi.fn(async () => ({ id: 'local', notesCount: 7, followingCount: 2, followersCount: 3 })),
	update: vi.fn(),
}));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: update }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fetchProfile }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'none', disableRegistration: true } }));
const access = vi.hoisted(() => ({ admin: false, moderator: false }));
vi.mock('@/i.js', () => ({
	$i: { id: 'local' },
	ensureSignin: vi.fn(),
	get iAmModerator() { return access.moderator; },
	get iAmAdmin() { return access.admin; },
}));
vi.mock('@/router.js', () => ({ mainRouter: {}, useRouter: () => ({}) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/utility/media-proxy.js', () => ({ getStaticImageUrl: (url: string) => url + '?static=1' }));

function renderProfile() {
	const account = reactive({
		id: 'local', policies: { canInvite: false }, username: 'linxi', host: null, description: 'My signature',
		bannerUrl: '/cover.png' as string | null, avatarDecorations: [{ id: 'frame' }],
		badgeRoles: [{ name: 'Artist', iconUrl: '/badge.png' }, { name: 'Other', iconUrl: null }],
	});
	vi.mocked(ensureSignin).mockReturnValue(account as unknown as ReturnType<typeof ensureSignin>);
	const view = render(My, { global: { stubs: {
		PageWithHeader: { template: '<main><slot name="header"/><slot/></main>' },
		MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
		MkAvatar: { props: ['user'], template: '<span>{{ user.avatarDecorations[0].id }}</span>' },
		MkUserName: true, MkAcct: true,
		Mfm: { props: ['text'], template: '<span>{{ text }}</span>' },
	} } });
	return { account, view };
}

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	access.admin = access.moderator = false;
	delete preferState.disableShowingAnimatedImages;
});

describe('my profile header', () => {
	test('refreshes cached profile counts without overwriting the rest of the account', async () => {
		renderProfile();
		await vi.waitFor(() => expect(update).toHaveBeenCalledWith({ notesCount: 7, followingCount: 2, followersCount: 3 }));
		expect(fetchProfile).toHaveBeenCalledOnce();
	});

	test('ignores a late response after leaving the page', async () => {
		const { view } = renderProfile();
		view.unmount();
		await Promise.resolve();
		expect(update).not.toHaveBeenCalled();
	});

	test('uses the signed-in account and keeps profile, edit and navigation links separate', () => {
		const { view } = renderProfile();
		expect(view.container.querySelector('a[href="/settings"]')?.getAttribute('aria-label')).toBe(i18n.ts.settings);
		expect(view.getByText('frame').closest('a')?.getAttribute('href')).toBe('/@linxi');
		expect(view.getByText(i18n.ts._community.myPage).getAttribute('href')).toBe('/@linxi');
		expect(view.getByText(i18n.ts._community.editProfile).getAttribute('href')).toBe('/settings/profile');
		expect(view.getByText('My signature')).toBeTruthy();
		expect(view.queryByAltText('Artist')).toBeNull();
		expect(view.container.querySelector('a[href="/my/achievements"]')).toBeTruthy();
		expect(view.queryByAltText('Other')).toBeNull();
		expect(view.container.querySelector('a[href="/@linxi/followers"]')).toBeTruthy();
		expect(view.container.querySelector('a[href="/admin/abuses"]')).toBeNull();
	});

	test('keeps personal content accessible without legacy creation or feed shortcuts', () => {
		const { view } = renderProfile();
		const paths = Array.from(view.container.querySelectorAll('a'), link => link.getAttribute('href'));
		for (const path of ['/works/library', '/my/favorites', '/my/drafts', '/explore#subscriptions']) {
			expect(paths.filter(value => value === path)).toHaveLength(1);
		}
		for (const path of ['/play#my', '/pages#my', '/gallery#my', '/my/antennas', '/my/lists', '/invite']) {
			expect(paths).not.toContain(path);
		}
	});

	test.each([
		[false, false],
		[true, false],
		[true, true],
	])('shows the correct management and media links for moderator %s and administrator %s', (moderator, admin) => {
		access.moderator = moderator;
		access.admin = admin;
		const { view } = renderProfile();
		const visible = (url: string) => !!view.container.querySelector(`a[href="${url}"]`);
		expect(visible('/admin')).toBe(moderator);
		expect(visible('/admin/abuses')).toBe(false);
		expect(visible('/my/reports')).toBe(true);
		expect(visible('/works/library')).toBe(true);
		expect(visible('/my/drive')).toBe(admin);
		expect(visible('/settings/drive/cleaner')).toBe(!admin);
	});

	test('uses the static image preference and falls back when a banner fails or is removed', async () => {
		preferState.disableShowingAnimatedImages = true;
		const { account, view } = renderProfile();
		const banner = view.getByAltText('');
		expect(banner.getAttribute('src')).toBe('/cover.png?static=1');
		const cover = banner.parentElement;
		await fireEvent.error(banner);
		expect(cover?.isConnected).toBe(false);
		expect(view.queryByAltText('')).toBeNull();
		account.bannerUrl = '/new.png';
		expect((await view.findByAltText('')).getAttribute('src')).toBe('/new.png?static=1');
		account.bannerUrl = null;
		await Promise.resolve();
		expect(view.queryByAltText('')).toBeNull();
	});
});
