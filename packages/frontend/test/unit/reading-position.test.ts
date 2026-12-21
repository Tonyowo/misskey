/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import { defineComponent, h, ref } from 'vue';
import { mainRouter } from '@/router.js';
import { useReadingPosition } from '@/composables/use-reading-position.js';

vi.mock('@/i.js', () => ({ $i: { id: 'reader' } }));
vi.mock('@/router.js', () => {
	const mainRouter = { on: vi.fn(), off: vi.fn(), getCurrentFullPath: () => window.location.pathname };
	return { mainRouter, useRouter: () => mainRouter };
});
vi.mock('@@/js/scroll.js', () => ({ getScrollContainer: (el: HTMLElement) => el }));

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	window.history.replaceState(null, '');
});

function setup(account = 'reader', index = 0, pages = 1, deleted = false) {
	let resize!: () => void;
	vi.stubGlobal('ResizeObserver', class {
		constructor(callback: () => void) {
			resize = callback;
		}

		observe() {}
		disconnect() {}
	});
	const key = JSON.stringify([account, window.location.pathname, 'popular']);
	window.history.replaceState({ communityPosition: { key, id: deleted ? 'gone' : 'saved', nextId: 'saved', index, top: 100 } }, '');
	const root = ref<HTMLElement | null>(null);
	const more = vi.fn(async () => {
		const el = document.createElement('div');
		el.dataset.scrollAnchor = --pages ? String(pages) : 'saved';
		el.getBoundingClientRect = () => new DOMRect(0, 480 - root.value!.scrollTop, 320, 120);
		root.value!.appendChild(el);
	});
	render(defineComponent({
		setup() {
			useReadingPosition(root, () => 'popular', more);
			return () => h('div', { ref: root }, [h('div', { 'data-scroll-anchor': 'new' })]);
		},
	}));
	return { root, resize, more };
}

test('loads a displaced anchor and stops compensating as soon as the reader scrolls', async () => {
	const { root, resize, more } = setup();
	resize();
	await vi.waitFor(() => expect(root.value!.scrollTop).toBe(380));
	expect(more).toHaveBeenCalledOnce();
	root.value!.dispatchEvent(new Event('wheel'));
	root.value!.scrollTop = 20;
	resize();
	expect(root.value!.scrollTop).toBe(20);
});

test('does not page through another account’s reading position', () => {
	const { more, resize } = setup('another');
	resize();
	expect(more).not.toHaveBeenCalled();
});

test('restores beyond eight pages and realigns after late layout without another resize', async () => {
	const { root, more, resize } = setup('reader', 480, 32);
	resize();
	await vi.waitFor(() => expect(root.value!.scrollTop).toBe(380));
	expect(more).toHaveBeenCalledTimes(32);
	root.value!.scrollTop -= 64;
	await vi.waitFor(() => expect(root.value!.scrollTop).toBe(380));
});

test('stops requesting history when scrolling starts during a page fetch', async () => {
	const { root, resize, more } = setup('reader', 480, 32);
	resize();
	root.value!.dispatchEvent(new Event('wheel'));
	await Promise.resolve();
	resize();
	expect(more).toHaveBeenCalledOnce();
});

test('bounds requests for an unreachable deep anchor', async () => {
	const { resize, more } = setup('reader', 9000, 100);
	resize();
	await vi.waitFor(() => expect(more).toHaveBeenCalledTimes(40));
	resize();
	expect(more).toHaveBeenCalledTimes(40);
});

test('uses the next visible neighbour if the original post disappeared', async () => {
	const { root, resize } = setup('reader', 0, 1, true);
	resize();
	await vi.waitFor(() => expect(root.value!.scrollTop).toBe(380));
});

test('returning to the top explicitly cancels delayed reading restoration', async () => {
	const { root, resize } = setup();
	resize();
	await vi.waitFor(() => expect(root.value!.scrollTop).toBe(380));
	const listener = vi.mocked(mainRouter.on).mock.calls.at(-1);
	expect(listener?.[0]).toBe('same');
	(listener?.[1] as () => void)();
	expect(window.history.state.communityPosition).toBeUndefined();
	root.value!.scrollTop = 0;
	resize();
	expect(root.value!.scrollTop).toBe(0);
});

test('remembers each feed across footer navigation and cache eviction, and forgets the top', () => {
	let resize!: () => void;
	vi.stubGlobal('ResizeObserver', class {
		constructor(callback: () => void) {
			resize = callback;
		}

		observe() {}
		disconnect() {}
	});
	const mount = (scope: string) => {
		window.history.replaceState({ fromApp: true }, '', '/');
		const root = ref<HTMLElement | null>(null);
		const view = render(defineComponent({
			setup() {
				useReadingPosition(root, () => scope);
				return () => h('div', { ref: root }, [h('div', { 'data-scroll-anchor': scope })]);
			},
		}));
		const el = root.value!;
		const card = el.firstElementChild as HTMLElement;
		Object.defineProperty(card, 'offsetHeight', { value: 200 });
		card.getBoundingClientRect = () => new DOMRect(0, 100 - el.scrollTop, 320, 200);
		resize();
		return { el, leave: () => {
			document.body.dispatchEvent(new Event('pointerdown'));
			view.unmount();
		} };
	};
	const plaza = mount('local');
	plaza.el.scrollTop = 250;
	plaza.leave();
	expect(window.history.state.fromApp).toBe(true);
	const following = mount('home');
	expect(following.el.scrollTop).toBe(0);
	following.el.scrollTop = 390;
	following.leave();
	const again = mount('local');
	expect(again.el.scrollTop).toBe(250);
	again.el.dispatchEvent(new Event('wheel'));
	again.el.scrollTop = 0;
	again.leave();
	expect(mount('local').el.scrollTop).toBe(0);
	expect(mount('home').el.scrollTop).toBe(390);
});
