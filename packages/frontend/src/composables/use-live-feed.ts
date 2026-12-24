/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { nextTick, onActivated, onDeactivated, onMounted, onUnmounted, watch, ref } from 'vue';
import type { Ref } from 'vue';
import type { IStream } from 'misskey-js';
import type { IPaginator } from '@/utility/paginator.js';
import { getScrollContainer, scrollToTop } from '@@/js/scroll.js';
import { useInterval } from '@@/js/use-interval.js';
import { visibleModals } from '@/utility/feedback.js';
import { useGlobalEvent } from '@/events.js';

export function canInsert(root: HTMLElement): boolean {
	if (window.document.hidden || visibleModals.value || !root.isConnected) return false;
	const pane = getScrollContainer(root);
	if ((pane?.scrollTop ?? window.scrollY) > 2) return false;
	if (window.document.activeElement?.matches('textarea, input, [contenteditable="true"], [role="textbox"]')) return false;
	if (window.document.fullscreenElement || window.document.querySelector('.pswp--open, dialog[open]')) return false;
	if (window.getSelection()?.isCollapsed === false) return false;
	const bounds = pane?.getBoundingClientRect();
	for (const body of root.querySelectorAll('[data-expanded-note]')) {
		const rect = body.getBoundingClientRect();
		if (rect.height && rect.bottom > (bounds?.top ?? 0) && rect.top < (bounds?.bottom ?? window.innerHeight)) return false;
	}
	return !Array.from(root.querySelectorAll<HTMLMediaElement>('video, audio')).some(media => !media.paused && !media.ended);
}

export function useLiveFeed(root: Readonly<Ref<HTMLElement | null>>, feed: IPaginator, stream: IStream | null, interval: number) {
	const active = ref(false);
	let timer: number | undefined;
	let pending = false;
	let frame = 0;
	let pausedAt = 0;

	function release() {
		const el = root.value;
		if (!active.value || !el || !feed.queuedAheadItemsCount.value || feed.fetching.value || !canInsert(el)) return;
		feed.releaseQueue(true);
		// Cancel the browser's scroll anchoring only for a reader already at the top.
		void nextTick(() => {
			if (active.value && root.value === el) scrollToTop(el, { behavior: 'instant' });
		});
	}

	function schedule() {
		if (!active.value || !feed.queuedAheadItemsCount.value || frame) return;
		frame = requestAnimationFrame(() => {
			frame = 0;
			release();
		});
	}

	function recover() {
		pending = true;
		if (timer != null || !active.value || window.document.hidden || !navigator.onLine) return;
		timer = window.setTimeout(async () => {
			timer = undefined;
			if (!active.value || window.document.hidden || !navigator.onLine || feed.fetching.value || feed.fetchingNewer.value) return;
			pending = false;
			if (feed.error.value) await feed.reload();
			else await feed.fetchNewer({ timeline: true });
		}, 350);
	}

	function onPageShow(event: PageTransitionEvent) {
		if (event.persisted) resume();
	}

	function resume() {
		if (!window.document.hidden) {
			schedule();
			recover();
		}
	}

	watch([feed.fetching, feed.fetchingNewer], ([loading, syncing]) => {
		if (!loading && !syncing && pending) recover();
	});
	watch([feed.queuedAheadItemsCount, active, visibleModals], ([count, enabled], _, cleanup) => {
		if (!enabled || !count) return;
		schedule();
		// Only watch scrolling and media/input completion while updates are waiting.
		const target = getScrollContainer(root.value) ?? window;
		target.addEventListener('scroll', schedule, { passive: true });
		const retry = window.setInterval(release, 1000);
		cleanup(() => {
			target.removeEventListener('scroll', schedule);
			window.clearInterval(retry);
		});
	}, { flush: 'post' });

	useGlobalEvent('notePosted', recover);
	useInterval(() => {
		if (stream?.state !== 'connected' || feed.fetchNewerFailed.value || pending) recover();
	}, interval, { immediate: false, afterMounted: true });

	onMounted(() => {
		active.value = true;
		stream?.on('_connected_', recover);
		window.addEventListener('online', resume);
		window.addEventListener('pageshow', onPageShow);
		window.document.addEventListener('visibilitychange', resume);
	});
	onActivated(() => {
		if (active.value) return;
		active.value = true;
		// A kept-alive timeline stays subscribed while a detail page is open.
		// Brief visits need no extra request unless a recovery was missed.
		if (stream?.state === 'connected' && !pending && !feed.error.value && !feed.fetchNewerFailed.value && performance.now() - pausedAt < interval) {
			schedule();
		} else {
			resume();
		}
	});

	function pause() {
		pausedAt = performance.now();
		active.value = false;
		window.clearTimeout(timer);
		timer = undefined;
		cancelAnimationFrame(frame);
		frame = 0;
	}

	onDeactivated(pause);
	onUnmounted(() => {
		pause();
		stream?.off('_connected_', recover);
		window.removeEventListener('online', resume);
		window.removeEventListener('pageshow', onPageShow);
		window.document.removeEventListener('visibilitychange', resume);
	});
}
