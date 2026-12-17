/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { InjectionKey } from 'vue';
import { getScrollContainer } from '@@/js/scroll.js';

export const timelineMediaState: InjectionKey<{
	menu: (open: boolean) => void;
	keep: () => void;
}> = Symbol('timelineMediaState');

const observers = new WeakMap<HTMLElement, IntersectionObserver>();
const callbacks = new WeakMap<Element, (entry: IntersectionObserverEntry) => void>();

// One observer per scroll pane. Keep nearby posts mounted for keyboard and fast scrolling.
export function observeTimelineItem(element: HTMLElement, callback: (entry: IntersectionObserverEntry) => void): () => void {
	const root = getScrollContainer(element.parentElement) ?? window.document.documentElement;
	let observer = observers.get(root);
	if (!observer) {
		observer = new IntersectionObserver(entries => {
			for (const entry of entries) callbacks.get(entry.target)?.(entry);
		}, { root, rootMargin: '1500px 0px' });
		observers.set(root, observer);
	}
	callbacks.set(element, callback);
	observer.observe(element);
	return () => {
		callbacks.delete(element);
		observer.unobserve(element);
	};
}
