/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import Cover from '@/pages/discovery-cover.vue';
import Season from '@/pages/explore.season.vue';

const dataSaver = vi.hoisted(() => ({ media: false }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { dataSaver } } }));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: async () => [
		{ id: 'a', title: '【活动】放映会', text: '一起看电影', imageUrl: '/event.jpg' },
		{ id: 'b', title: '【活动】【同人】线稿', text: '#线稿', imageUrl: '/art.jpg' },
	],
}));

afterEach(() => {
	cleanup();
	dataSaver.media = false;
});

test('a failed event cover preserves the destination and leaves other discussion artwork alone', async () => {
	const view = render(Season, {
		props: { showEvent: true },
		global: { stubs: { MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' } } },
	});
	const link = (await view.findByText('放映会')).closest('a')!;
	await fireEvent.error(link.querySelector('img')!);
	expect(link.getAttribute('href')).toBe('/explore#events');
	expect(link.querySelector('img')).toBeNull();
	expect(link.firstElementChild?.classList.contains('ti-calendar')).toBe(true);
	const art = view.container.querySelector('img')!;
	expect(art.getAttribute('src')).toBe('/art.jpg');
	expect(art.getAttribute('loading')).toBe('lazy');
	await fireEvent.error(art);
	expect(view.container.querySelector('.ti-palette')).toBeTruthy();
});

test('a hero without an icon collapses after failure and accepts a new URL', async () => {
	const view = render(Cover, { props: { src: '/first.jpg' } });
	const first = view.container.querySelector('img')!;
	await fireEvent.error(first);
	expect(view.container.childElementCount).toBe(0);
	await view.rerender({ src: '/second.jpg' });
	await fireEvent.error(first);
	const next = view.container.querySelector('img')!;
	expect(next.getAttribute('src')).toBe('/second.jpg');
	Object.defineProperties(next, { naturalWidth: { value: 1 }, naturalHeight: { value: 1 } });
	await fireEvent.load(next);
	expect(view.container.childElementCount).toBe(0);
});

test('a topic stays on its icon with no URL or while media saving is enabled', async () => {
	const view = render(Cover, { props: { src: '  ', icon: 'ti ti-hash' }, attrs: { class: 'thumbnail' } });
	expect(view.container.querySelector('.ti-hash.thumbnail')).toBeTruthy();
	dataSaver.media = true;
	await view.rerender({ src: '/cover.jpg' });
	expect(view.container.querySelector('img')).toBeNull();
	expect(view.container.querySelector('.ti-hash.thumbnail')).toBeTruthy();
});
