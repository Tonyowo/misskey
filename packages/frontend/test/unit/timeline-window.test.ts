/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { nextTick } from 'vue';
import type { entities } from 'misskey-js';
import MkTimelineItem from '@/components/MkTimelineItem.vue';

const { events } = vi.hoisted(() => ({ events: new Map<string, (value: string) => void>() }));
vi.mock('@/events.js', () => ({ useGlobalEvent: (key: string, handler: (value: string) => void) => events.set(key, handler) }));
vi.mock('@/plugin.js', () => ({ getPluginHandlers: () => [] }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { skipNoteRender: true } } }));
vi.mock('@@/js/scroll.js', () => ({ getScrollContainer: (el: Element) => el }));
vi.mock('@/components/MkNote.vue', async () => {
	const { defineComponent, h, ref } = await import('vue');
	return {
		default: defineComponent({
			props: ['note'],
			setup(props, { expose }) {
				const rootEl = ref<HTMLElement>();
				expose({ rootEl, timelineSnapshot: () => props.note });
				return () => h('article', { ref: rootEl, tabindex: 0 }, [h('button', props.note.text), props.note.renote?.text]);
			},
		}),
	};
});

afterEach(() => {
	cleanup();
	events.clear();
	vi.unstubAllGlobals();
});

async function setup() {
	let update!: (entries: Partial<IntersectionObserverEntry>[]) => void;
	const unobserve = vi.fn();
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback: typeof update) {
			update = callback;
		}

		observe() {}
		unobserve = unobserve;
	});
	const note = { id: 'quote', text: '引用', renoteId: 'source', renote: { id: 'source', text: '原帖' } } as entities.Note;
	const view = render(MkTimelineItem, { props: { note }, attrs: { 'data-scroll-anchor': note.id } });
	await nextTick();
	const target = () => view.container.querySelector<HTMLElement>('[data-scroll-anchor]')!;
	const move = async (isIntersecting: boolean) => {
		update([{ target: target(), isIntersecting, boundingClientRect: new DOMRect(0, 0, 320, 281.5) }]);
		await nextTick();
	};
	return { view, target, move, unobserve };
}

test('offscreen cards preserve height and restore keyboard focus without resurrecting deleted quotes', async () => {
	const { target, move, unobserve } = await setup();
	const card = target();
	await move(false);
	expect(unobserve).toHaveBeenCalledWith(card);
	expect(target().style.height).toBe('281.5px');
	events.get('noteDeleted')!('source');
	target().focus();
	await nextTick();
	await nextTick();
	expect(document.activeElement).toBe(target());
	expect(target().textContent).toBe('引用');
});

test('interacted and focused cards stay mounted', async () => {
	const { target, move, view } = await setup();
	const card = target();
	card.focus();
	await move(false);
	expect(target()).toBe(card);
	card.blur();
	await fireEvent.click(view.getByRole('button'));
	await move(false);
	expect(target()).toBe(card);
});

test('deleted offscreen cards are removed', async () => {
	const { target, move } = await setup();
	await move(false);
	events.get('noteDeleted')!('quote');
	await nextTick();
	expect(target()).toBeNull();
});

test('a dismissed menu does not permanently pin a timeline card', async () => {
	const { target, move, view } = await setup();
	const button = view.getByRole('button');
	button.dataset.timelineMenu = '';
	await fireEvent.click(button);
	await move(false);
	expect(target().style.height).toBe('281.5px');
	await move(true);
	expect(target().textContent).toContain('引用');
});
