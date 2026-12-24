/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import Nav from '@/pages/kuping-nav.vue';

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: router, useRouter: () => router }));

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	window.history.replaceState(null, '');
});

test.each(['discover', 'library', 'calendar'] as const)('shows one current destination for %s', async current => {
	const { container } = render(Nav, { props: { current }, global: { stubs: {
		MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
	} } });
	expect(container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
	const paths = { discover: '/works', library: '/works/library', calendar: '/works/calendar' };
	expect(Array.from(container.querySelectorAll('a'), a => a.getAttribute('href'))).toEqual(Object.values(paths).filter(path => path !== paths[current]));
	const button = container.querySelector('button');
	if (current === 'discover') {
		expect(button).toBeNull();
		return;
	}
	await fireEvent.click(button!);
	expect(router.replace).toHaveBeenCalledWith('/works');
	const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
	window.history.replaceState({ fromApp: true }, '');
	await fireEvent.click(button!);
	expect(back).toHaveBeenCalledOnce();
});
