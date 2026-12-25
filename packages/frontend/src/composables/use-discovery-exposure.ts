/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pulseDay, recordExposure, recordSignal } from '@/utility/community-pulse.js';
import { computed, inject, provide, ref, watch } from 'vue';
import type { InjectionKey, Ref } from 'vue';

type Surface = 'home' | 'explore' | 'plaza';

// Keep recent screen impressions in memory. Never count a prefetched card as viewed.
const recent = new Set<string>();
export function recentDiscovery() {
	ensureDay();
	return new Set(recent);
}
const surface: InjectionKey<(id: string) => Surface | null> = Symbol('discovery');

// In-memory only. No IDs are sent or saved across reloads/account changes.
const impressions = ref<{ id: string; author: string; hidden: boolean }[]>([]);
const explored = ref(new Set<string>());

let date = '';

function ensureDay() {
	const today = pulseDay();
	if (date === today) return;
	date = today;
	impressions.value = [];
	explored.value.clear();
	recent.clear();
}

export function provideDiscovery(surfaceFor: (id: string) => Surface | null) {
	provide(surface, surfaceFor);
	return computed(() => {
		const list = impressions.value;
		return {
			n: list.length,
			authors: new Set(list.map(item => item.author)).size,
			repeat: list.filter(item => explored.value.has(item.id)).length,
			hidden: Math.round(100 * list.filter(item => item.hidden).length / (list.length || 1)),
		};
	});
}

export function observeDiscovery(element: Readonly<Ref<Element | null>>, note: { id: string; userId: string }, hidden: Readonly<Ref<unknown>>) {
	const surfaceFor = inject(surface, null);
	if (!surfaceFor?.(note.id) || typeof IntersectionObserver === 'undefined') return;
	watch(element, (el, _, cleanup) => {
		if (!el) return;

		function resume() {
			if (!window.document.hidden && el) {
				observer.unobserve(el);
				observer.observe(el);
			}
		}

		function stop() {
			observer.disconnect();
			window.document.removeEventListener('visibilitychange', resume);
		}

		const observer = new IntersectionObserver(entries => {
			if (!entries.some(entry => entry.isIntersecting) || window.document.hidden) return;
			const location = surfaceFor(note.id);
			if (!location) return;
			stop();
			ensureDay();
			if (hidden.value) return;
			recent.delete(note.id);
			recent.add(note.id);
			if (recent.size > 150) recent.delete(recent.values().next().value!);
			if (location === 'explore') {
				recordSignal(note.id, 'overlaps');
				explored.value.add(note.id);
				if (explored.value.size > 100) explored.value.delete([...explored.value][0]);
			} else if (!impressions.value.some(item => item.id === note.id)) {
				recordExposure(note.id, note.userId, explored.value.has(note.id));
				impressions.value.push({ id: note.id, author: note.userId, hidden: false });
				if (impressions.value.length > 20) impressions.value.shift();
			}
		});
		observer.observe(el);
		window.document.addEventListener('visibilitychange', resume);
		cleanup(stop);
	}, { immediate: true, flush: 'post' });
	watch(hidden, rule => {
		ensureDay();
		const item = impressions.value.find(entry => entry.id === note.id);
		const location = surfaceFor(note.id);
		if (rule && (location === 'home' || location === 'plaza')) {
			if (item) item.hidden = true;
			recordSignal(note.id, 'hides');
		}
	});
}
