/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { inject, onActivated, onDeactivated, provide, ref, shallowRef, watch } from 'vue';
import type { InjectionKey, Ref } from 'vue';
import type { entities } from 'misskey-js';
import { miLocalStorage } from '@/local-storage.js';
import { visibleModals } from '@/utility/feedback.js';
import { canRemember, localHistory } from '@/utility/community-history.js';

type Seen = { since: number; ids: string[]; times: number[]; followedAt?: number; anchor?: string };
const feed: InjectionKey<{ user: string; following: boolean; seen: Ref<Seen | null>; read: (id: string, time: number) => void }> = Symbol('feed updates');

// Share impressions across following and subscriptions. Never store post contents or private IDs.
export function feedState(user: string, now = Date.now()) {
	const key = `feedSeen:${user}` as const;
	try {
		if (!localHistory(user, 'views').read().enabled) return null;
		const old = miLocalStorage.getItemAsJson(key);
		if (Number.isSafeInteger(old?.since) && Array.isArray(old.ids) && Array.isArray(old.times) && old.times.length === old.ids.length) return old as Seen;
		const state: Seen = { since: now, ids: [], times: [] };
		miLocalStorage.setItemAsJson(key, state);
		return state;
	} catch {
		return null;
	}
}

export function isFresh(note: entities.Note, user: string, seen: Seen | null) {
	return !!seen && note.userId !== user && !note.renoteId && canRemember(note)
		&& Date.parse(note.createdAt) > seen.since && !seen.ids.includes(note.id);
}

export function dismissCatchUp(user: string) {
	const state = feedState(user);
	if (!state) return;
	try {
		miLocalStorage.setItemAsJson(`feedSeen:${user}`, { ...state, followedAt: Date.now() });
	} catch { /* The card stays closed even without persistent storage. */ }
}

export function provideFeedUpdates(user: string, following = false) {
	const seen = shallowRef(feedState(user));
	onActivated(() => { seen.value = feedState(user); });
	provide(feed, {
		user, seen, following,
		read(id, time) {
			const latest = feedState(user);
			if (!latest) {
				seen.value = null;
				return;
			}
			const known = latest.ids.includes(id) || (latest.ids.length >= 400 && time <= latest.since);
			const ids = known ? latest.ids : [id, ...latest.ids];
			const times = known ? latest.times : [time, ...latest.times];
			let since = latest.since;
			if (ids.length > 400) {
				const oldest = times.indexOf(Math.min(...times));
				since = Math.max(since, times[oldest]);
				ids.splice(oldest, 1);
				times.splice(oldest, 1);
			}
			seen.value = { ...latest, since, ids, times };
			if (following) {
				seen.value.followedAt = Date.now();
				seen.value.anchor = id;
			}
			try {
				miLocalStorage.setItemAsJson(`feedSeen:${user}`, seen.value);
			} catch { /* Keep reading available with storage disabled. */ }
		},
	});
}

export function useFeedUpdate(note: entities.Note, root: () => HTMLElement | null | undefined) {
	const context = inject(feed, null);
	const fresh = ref(false);
	if (!context || note.userId === context.user || note.renoteId || !canRemember(note) || typeof IntersectionObserver === 'undefined') return fresh;
	const active = ref(true);
	onDeactivated(() => { active.value = false; });
	onActivated(() => { active.value = true; });
	watch(() => isFresh(note, context.user, context.seen.value), value => { fresh.value = value; }, { immediate: true });
	watch([root, active, visibleModals, () => !!context.seen.value && (context.following || !context.seen.value.ids.includes(note.id))], ([el, enabled, modal, pending], _, cleanup) => {
		if (!el || !enabled || modal || !pending) return;
		const header = el.querySelector('article header');
		if (!header) return;
		let timer: number | undefined;
		let visible = false;

		function schedule() {
			window.clearTimeout(timer);
			if (visible && !window.document.hidden) timer = window.setTimeout(() => {
				if (el?.isConnected && !window.document.hidden && !visibleModals.value) context?.read(note.id, Date.parse(note.createdAt));
			}, 3000);
		}

		const observer = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting && entry.intersectionRatio >= 0.6;
			schedule();
		}, { threshold: 0.6 });
		observer.observe(header);
		window.document.addEventListener('visibilitychange', schedule);
		cleanup(() => {
			observer.disconnect();
			window.clearTimeout(timer);
			window.document.removeEventListener('visibilitychange', schedule);
		});
	}, { immediate: true });
	return fresh;
}
