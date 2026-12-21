/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, ref } from 'vue';
import type { Ref } from 'vue';
import MkEmojiPickerDialog from '@/components/MkEmojiPickerDialog.vue';
import { popup } from '@/os.js';
import { prefer } from '@/preferences.js';

type EmojiPickerStyle = 'auto' | 'popup' | 'drawer';

/**
 * 絵文字ピッカーを表示する。
 * 類似の機能として{@link ReactionPicker}が存在しているが、この機能とは動きが異なる。
 * 投稿フォームなどで絵文字を選択する時など、絵文字ピックアップ後でもダイアログが消えずに残り、
 * 一度表示したダイアログを連続で使用できることが望ましいシーンでの利用が想定される。
 */
class EmojiPicker {
	private anchorElement: Ref<HTMLElement | null> = ref(null);
	private preferType: Ref<EmojiPickerStyle | null> = ref(null);
	private manualShowing = ref(false);
	private emojisRef = computed(() => {
		const id = prefer.r.emojiPaletteForMain.value;
		const palettes = prefer.r.emojiPalettes.value;
		return (id == null ? palettes[0] : palettes.find(palette => palette.id === id))?.emojis ?? [];
	});
	private onChosen?: (emoji: string) => void;
	private onClosed?: () => void;

	private registered = false;

	private registerPopup() {
		popup(MkEmojiPickerDialog, {
			anchorElement: this.anchorElement,
			preferType: this.preferType,
			pinnedEmojis: this.emojisRef,
			asReactionPicker: false,
			manualShowing: this.manualShowing,
			choseAndClose: false,
		}, {
			done: emoji => {
				if (this.manualShowing.value) this.onChosen?.(emoji);
			},
			close: () => {
				this.manualShowing.value = false;
				this.onChosen = undefined;
			},
			closed: () => {
				if (this.manualShowing.value) return;
				const callback = this.onClosed;
				this.onClosed = undefined;
				this.anchorElement.value = null;
				this.preferType.value = null;
				callback?.();
			},
		});
	}

	public show(
		anchorElement: HTMLElement,
		onChosen?: EmojiPicker['onChosen'],
		onClosed?: EmojiPicker['onClosed'],
		options?: {
			preferType?: EmojiPickerStyle;
		},
	) {
		const previous = this.onClosed;
		this.anchorElement.value = anchorElement;
		this.preferType.value = options?.preferType ?? null;
		this.manualShowing.value = true;
		this.onChosen = onChosen;
		this.onClosed = onClosed;

		// Mount synchronously on the first gesture so mobile browsers can focus the picker.
		if (!this.registered) {
			this.registerPopup();
			this.registered = true;
		}
		previous?.();
	}
}

export const emojiPicker = new EmojiPicker();
