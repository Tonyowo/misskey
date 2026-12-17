/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { nextTick } from 'vue';
import type { entities } from 'misskey-js';
import { file, note as fakeNote } from '../../.storybook/fakes.js';
import MkNoteSimple from '@/components/MkNoteSimple.vue';

const { handlers, subscribe } = vi.hoisted(() => ({ handlers: new Map<string, (payload: any) => void>(), subscribe: vi.fn() }));
vi.mock('@/composables/use-note-capture.js', () => ({ useNoteCapture: () => ({ subscribe }) }));
vi.mock('@/events.js', () => ({ useGlobalEvent: (name: string, callback: (payload: any) => void) => handlers.set(name, callback) }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: { props: ['mediaList'], template: '<div v-for="media in mediaList" :key="media.id">{{ media.id }}</div>' } }));
vi.mock('@/components/MkCwButton.vue', () => ({ default: { props: ['modelValue'], template: `<button @click="$emit('update:modelValue', !modelValue)">toggle</button>` } }));
vi.mock('@/components/MkNoteHeader.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkSubNoteContent.vue', () => ({ default: { props: ['note'], template: '<div>{{ note.text }}</div>' } }));

const options = { global: { stubs: { MkAvatar: true, Mfm: true } } };
afterEach(() => { cleanup(); handlers.clear(); subscribe.mockClear(); });

describe('live comments and historical snapshots', () => {
	test('removes previously unlocked content on a permission update and removes deleted comments', async () => {
		const original = { ...fakeNote(), text: 'unlocked secret', cw: null, hasReplyVisibleContent: true };
		const view = render(MkNoteSimple, { ...options, props: { note: original, live: true } });
		expect(subscribe).toHaveBeenCalledOnce();
		expect(view.queryByText('unlocked secret')).not.toBeNull();
		handlers.get('noteUpdated')!({ ...original, text: 'public only' } satisfies entities.Note);
		await nextTick();
		expect(view.queryByText('unlocked secret')).toBeNull();
		expect(view.queryByText('public only')).not.toBeNull();
		handlers.get('noteDeleted')!(original.id);
		await nextTick();
		expect(view.queryByText('public only')).toBeNull();
	});
	test('keeps historical snapshots immutable without a live subscription', () => {
		const original = { ...fakeNote(), text: 'historical version', cw: null };
		const view = render(MkNoteSimple, { ...options, props: { note: original } });
		expect(subscribe).not.toHaveBeenCalled();
		expect(handlers.size).toBe(0);
		expect(view.queryByText('historical version')).not.toBeNull();
	});
});

describe('quoted media', () => {
	const ordinary = { ...file(), id: 'plain-image' };
	const sensitive = { ...file(true), id: 'sensitive-image' };
	const original = { ...fakeNote(), cw: null, files: [ordinary, sensitive] };

	test('previews only ordinary images and removes them on deletion', async () => {
		const view = render(MkNoteSimple, { ...options, props: { note: original, quote: true } });
		expect(view.getByText(ordinary.id)).toBeTruthy();
		expect(view.queryByText(sensitive.id)).toBeNull();
		expect(view.container.querySelector('details')?.open).toBe(false);
		handlers.get('noteDeleted')!(original.id);
		await nextTick();
		expect(view.queryByText(ordinary.id)).toBeNull();
	});

	test('keeps the complete quote behind a content warning, including empty warnings', async () => {
		const view = render(MkNoteSimple, { ...options, props: { note: { ...original, cw: '' }, quote: true } });
		expect(view.queryByText(ordinary.id)).toBeNull();
		await fireEvent.click(view.getByText('toggle'));
		expect(view.getByText(ordinary.id)).toBeTruthy();
		expect(view.queryByText(sensitive.id)).toBeNull();
		await fireEvent.click(view.getByText('toggle'));
		expect(view.queryByText(ordinary.id)).toBeNull();
	});

	test('does not preview hidden or deleted attachments', async () => {
		const view = render(MkNoteSimple, { ...options, props: { note: { ...original, isHidden: true }, quote: true } });
		expect(view.queryByText(ordinary.id)).toBeNull();
		await view.rerender({ note: { ...original, deletedAt: original.createdAt } });
		expect(view.queryByText(ordinary.id)).toBeNull();
	});
});
