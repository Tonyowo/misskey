/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, reactive } from 'vue';
import type { ObjectDirective } from 'vue';
import { claimAchievement } from '@/utility/achievements.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { globalEvents } from '@/events.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

const known = reactive(new Map<string, boolean>());
const pending = reactive(new Set<string>());
const visible = new Map<Element, string>();
const observed = new Map<Element, string>();
const queued = new Set<string>();
const checkedAt = new Map<string, number>();
const reads = new Map<string, symbol>();
let observer: IntersectionObserver | undefined;
let timer: number | undefined;
let poll: number | undefined;

function forgetFavorite(id: string) {
	known.delete(id);
	checkedAt.delete(id);
}

function rememberFavorite(id: string, saved: boolean) {
	known.delete(id);
	known.set(id, saved);
	checkedAt.set(id, performance.now());
	if (known.size > 500) {
		forgetFavorite(known.keys().next().value!);
	}
}

async function fetchBatch(noteIds: string[]) {
	const ticket = Symbol();
	for (const id of noteIds) reads.set(id, ticket);
	try {
		const saved = new Set(await misskeyApi('notes/favorites/statuses', { noteIds }));
		for (const id of noteIds) {
			if (reads.get(id) !== ticket) continue;
			const previous = known.get(id);
			rememberFavorite(id, saved.has(id));
			if (previous != null && previous !== saved.has(id)) globalEvents.emit('favoriteChanged', id, saved.has(id));
		}
	} catch {
		for (const id of noteIds) {
			if (reads.get(id) === ticket) forgetFavorite(id);
		}
	} finally {
		for (const id of noteIds) {
			if (reads.get(id) === ticket) reads.delete(id);
		}
	}
}

function queue(id: string, refresh = false) {
	// Ignore quick re-entries, but always revalidate on focus and periodic refresh.
	const last = checkedAt.get(id);
	if (!refresh && (reads.has(id) || (last != null && known.has(id) && performance.now() - last < 15000))) return;
	if (pending.has(id) || window.document.hidden) return;
	queued.add(id);
	if (timer != null) return;
	timer = window.setTimeout(() => {
		timer = undefined;
		const ids = [...queued].filter(id => !pending.has(id));
		queued.clear();
		for (let i = 0; i < ids.length; i += 100) void fetchBatch(ids.slice(i, i + 100));
	}, 60);
}

function refreshVisible() {
	for (const id of visible.values()) queue(id, true);
}

// Only the signed-in favorite buttons bind this directive. One observer covers
// both the cached timeline and the current detail page.
export const vObserveFavorite: ObjectDirective<HTMLElement, string> = {
	mounted(el, { value }) {
		if (!observed.size) {
			window.addEventListener('focus', refreshVisible);
			window.document.addEventListener('visibilitychange', refreshVisible);
			poll = window.setInterval(refreshVisible, 60000);
		}
		observed.set(el, value);
		if (typeof window.IntersectionObserver === 'undefined') {
			visible.set(el, value);
			queue(value);
			return;
		}
		observer ??= new IntersectionObserver(entries => {
			for (const entry of entries) {
				const id = observed.get(entry.target);
				if (id && entry.isIntersecting) {
					visible.set(entry.target, id);
					queue(id);
				} else {
					visible.delete(entry.target);
				}
			}
		}, { rootMargin: '240px' });
		observer.observe(el);
	},
	beforeUnmount(el) {
		observer?.unobserve(el);
		observed.delete(el);
		visible.delete(el);
		if (observed.size) return;
		window.removeEventListener('focus', refreshVisible);
		window.document.removeEventListener('visibilitychange', refreshVisible);
		window.clearInterval(poll);
		window.clearTimeout(timer);
		timer = undefined;
		queued.clear();
		reads.clear();
		observer?.disconnect();
		observer = undefined;
	},
};

export async function changeFavorite(noteId: string, requested?: boolean, addToClip?: () => void) {
	if (pending.has(noteId)) return;
	pending.add(noteId);
	reads.delete(noteId);
	queued.delete(noteId);
	try {
		let save = requested;
		if (save == null) {
			const current = known.get(noteId) ?? (await misskeyApi('notes/state', { noteId })).isFavorited;
			rememberFavorite(noteId, current);
			save = !current;
		}
		try {
			await misskeyApi(save ? 'notes/favorites/create' : 'notes/favorites/delete', { noteId });
		} catch (err) {
			// Another device may have completed the same operation.
			if (!err || typeof err !== 'object' || !('code' in err) || err.code !== (save ? 'ALREADY_FAVORITED' : 'NOT_FAVORITED')) throw err;
		}
		rememberFavorite(noteId, save);
		globalEvents.emit('favoriteChanged', noteId, save);
		if (save) claimAchievement('noteFavorited1');
		os.toast(save ? i18n.ts._community.savedPrivate : i18n.ts._community.removedPrivate,
			save
				? (addToClip ? { label: i18n.ts._communityContent.addCollection, run: addToClip } : undefined)
				: { label: i18n.ts._communitySafety.undo, run: () => changeFavorite(noteId, true, addToClip) },
			'favorite:' + noteId);
	} catch (err) {
		forgetFavorite(noteId);
		os.alert({ type: 'error', text: err instanceof Error ? err.message : i18n.ts.somethingHappened });
	} finally {
		pending.delete(noteId);
	}
}

export function useNoteFavorite(noteId: string, initiallySaved = false, addToClip?: () => void) {
	if (initiallySaved && !pending.has(noteId) && !known.has(noteId)) {
		rememberFavorite(noteId, true);
		checkedAt.delete(noteId);
	}
	return {
		saved: computed(() => known.get(noteId)),
		saving: computed(() => pending.has(noteId)),
		saveNote: () => changeFavorite(noteId, undefined, addToClip),
	};
}
