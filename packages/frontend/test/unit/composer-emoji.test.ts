/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { createApp, ref, shallowRef } from 'vue';
import { useComposerEmoji } from '@/composables/use-composer-emoji.js';

test('replaces the selected text once and restores the caret after consecutive emoji', () => {
	const text = ref('今天晴天！');
	const setSelectionRange = vi.fn();
	const focus = vi.fn();
	const editor = shallowRef({
		getSelectionRange: () => ({ start: 2, end: 4 }),
		getRootEl: () => null,
		blur: vi.fn(),
		focus,
		setSelectionRange,
	} as unknown as NonNullable<Parameters<typeof useComposerEmoji>[0]['value']>);
	const app = createApp({
		setup: () => useComposerEmoji(editor, text),
		render: () => null,
	});
	const panel = app.mount(document.createElement('div')) as unknown as Pick<ReturnType<typeof useComposerEmoji>, 'toggleEmoji' | 'chooseEmoji' | 'dismissEmoji'>;
	try {
		panel.toggleEmoji();
		panel.chooseEmoji('🌤️');
		panel.chooseEmoji(':sun:');
		expect(text.value).toBe('今天🌤️:sun:！');
		expect(focus).not.toHaveBeenCalled();
		expect(panel.dismissEmoji()).toBe(true);
		expect(setSelectionRange).toHaveBeenCalledWith(text.value.length - 1, text.value.length - 1);
		panel.chooseEmoji('🌙');
		expect(text.value).toBe('今天🌤️:sun:！');
		expect(panel.dismissEmoji()).toBe(false);
	} finally {
		app.unmount();
	}
});
