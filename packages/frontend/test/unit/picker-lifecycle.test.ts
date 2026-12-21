/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { ref, unref } from 'vue';
import { preferReactive } from '../setup.unit.js';
import { emojiPicker } from '@/utility/emoji-picker.js';
import { reactionPicker } from '@/utility/reaction-picker.js';
import { popup } from '@/os.js';
import type MkEmojiPickerDialog from '@/components/MkEmojiPickerDialog.vue';

vi.mock('@/components/MkEmojiPickerDialog.vue', () => ({ default: {} }));
vi.mock('@/os.js', () => ({ popup: vi.fn() }));

test('pickers mount once, follow palette changes and release closed targets', () => {
	preferReactive.emojiPaletteForMain = ref(null);
	preferReactive.emojiPaletteForReaction = ref('b');
	preferReactive.emojiPalettes = ref([{ id: 'a', emojis: ['😀'] }, { id: 'b', emojis: ['🌙'] }]);
	const calls = vi.mocked(popup<typeof MkEmojiPickerDialog>).mock.calls;
	const button = document.createElement('button');
	const done = vi.fn();
	const closed = vi.fn();
	expect(popup).not.toHaveBeenCalled();
	emojiPicker.show(button, done, closed);
	const [, props, events = {}] = calls[0];
	expect(unref(props.pinnedEmojis)).toEqual(['😀']);
	preferReactive.emojiPaletteForMain.value = 'b';
	expect(unref(props.pinnedEmojis)).toEqual(['🌙']);
	events.done?.('🌙');
	events.close?.();
	events.done?.('😀');
	expect(done).toHaveBeenCalledTimes(1);
	emojiPicker.show(button, done);
	events.closed?.();
	expect(closed).toHaveBeenCalledTimes(1);
	expect(unref(props.anchorElement)).toBe(button);
	events.close?.();
	events.closed?.();
	expect(unref(props.anchorElement)).toBeNull();
	expect(popup).toHaveBeenCalledTimes(1);
	reactionPicker.show(button, null);
	const [, reactions, handlers = {}] = calls[1];
	expect(unref(reactions.pinnedEmojis)).toEqual(['🌙']);
	handlers.close?.();
	handlers.closed?.();
	expect(unref(reactions.anchorElement)).toBeNull();
});
