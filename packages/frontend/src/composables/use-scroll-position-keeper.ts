/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { throttle } from 'throttle-debounce';
import { nextTick, onActivated, onDeactivated, onUnmounted, watch } from 'vue';
import type { Ref } from 'vue';

// note render skippingがオンだとズレるため、遷移直前にスクロール範囲に表示されているdata-scroll-anchor要素を特定して、復元時に当該要素までスクロールするようにする

// Most touches land on a visible card. Avoid measuring the offscreen tail
// of a long feed. Gaps, overlays and non-list layouts use the normal scan.
export function visibleScrollAnchor(container: HTMLElement, rect: DOMRect): HTMLElement | null {
	const hit = window.document.elementFromPoint?.(rect.left + rect.width / 2, rect.top + rect.height / 2);
	const anchor = hit?.closest<HTMLElement>('[data-scroll-anchor]');
	return anchor && container.contains(anchor) ? anchor : null;
}

export function useScrollPositionKeeper(scrollContainerRef: Ref<HTMLElement | null | undefined>): void {
	let anchorId: string | null = null;
	// キャプチャ時のアンカー要素上端のコンテナ上端からの距離
	let anchorContainerLocalY = 0;
	let savedScrollTop = 0;
	let ready = true;
	let generation = 0;
	let timer: number | undefined;

	function cancelRestore() {
		generation++;
		window.clearTimeout(timer);
		ready = true;
	}

	onUnmounted(cancelRestore);

	watch(scrollContainerRef, (el, _, cleanup) => {
		if (!el) return;

		const captureAnchor = () => {
			if (!el) return;
			if (!ready || !el.isConnected) return;
			anchorId = null;

			if (el.scrollTop < 100) {
				// 上部にいるときはanchorを参照するとズレの原因になるし位置復元するメリットも乏しいため設定しない
				return;
			}

			const scrollContainerRect = el.getBoundingClientRect();
			const viewPosition = scrollContainerRect.top + scrollContainerRect.height / 2;

			const visible = visibleScrollAnchor(el, scrollContainerRect);
			const anchorEls = visible ? [visible] : el.querySelectorAll<HTMLElement>('[data-scroll-anchor]');
			for (let i = anchorEls.length - 1; i > -1; i--) { // 下から見た方が速い
				const anchorEl = anchorEls[i];
				const anchorTop = anchorEl.getBoundingClientRect().top;
				// 上端が viewPosition 以下の最初の要素（＝中央を跨ぐか、中央より上にある中で最も近いもの）を選択する
				// 最下部スクロール時に min-height による空白に viewPosition が入った場合も最後のアイテムをキャプチャできる
				if (anchorTop <= viewPosition) {
					anchorId = anchorEl.getAttribute('data-scroll-anchor');
					anchorContainerLocalY = anchorTop - scrollContainerRect.top;
					break;
				}
			}
		};

		// ほんとはscrollイベントじゃなくてonBeforeDeactivatedでやりたい
		// https://github.com/vuejs/vue/issues/9454
		// https://github.com/vuejs/rfcs/pull/284
		const captureOnScroll = throttle(1000, captureAnchor);
		el.addEventListener('scroll', captureOnScroll, { passive: true });
		// スクロール後すぐにクリックするとthrottleによりanchorIdが古いまま残るため、
		// pointerdownで遷移直前のアンカーを同期的に取得する
		const beforeInput = () => {
			cancelRestore();
			captureAnchor();
		};
		el.addEventListener('pointerdown', beforeInput, { passive: true });
		el.addEventListener('wheel', cancelRestore, { passive: true });
		cleanup(() => {
			captureOnScroll.cancel();
			el.removeEventListener('scroll', captureOnScroll);
			el.removeEventListener('pointerdown', beforeInput);
			el.removeEventListener('wheel', cancelRestore);
		});
	}, {
		immediate: true,
	});

	const restore = () => {
		if (!anchorId) return;
		const scrollContainer = scrollContainerRef.value;
		if (!scrollContainer) return;
		const scrollAnchorEl = scrollContainer.querySelector<HTMLElement>(`[data-scroll-anchor="${CSS.escape(anchorId)}"]`);
		if (!scrollAnchorEl) return;
		const anchorRect = scrollAnchorEl.getBoundingClientRect();
		// anchorContentY: コンテンツ先頭からのアンカー要素上端の距離（scrollTopに依存しない）
		const anchorContentY = scrollContainer.scrollTop + anchorRect.top - scrollContainer.getBoundingClientRect().top;
		// キャプチャ時と同じ scrollTop になるよう直接セット（コンテナ高さ変化に依存しない）
		scrollContainer.scrollTop = anchorContentY - anchorContainerLocalY;
	};

	onDeactivated(() => {
		cancelRestore();
		const el = scrollContainerRef.value;
		if (el) savedScrollTop = el.scrollTop;
		ready = false;
	});

	onActivated(() => {
		if (ready) return;
		const current = ++generation;
		restore();
		nextTick(() => {
			if (current !== generation) return;
			restore();
			timer = window.setTimeout(() => {
				restore();

				// anchor方式が失敗した場合（anchorIdがnullまたは要素が見つからない場合）の
				// フォールバック
				const el = scrollContainerRef.value;
				if (el && el.scrollTop === 0 && savedScrollTop > 0) {
					el.scrollTop = savedScrollTop;
				}

				ready = true;
			}, 100);
		});
	});
}
