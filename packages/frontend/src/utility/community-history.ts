/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { randomId } from '@/utility/random-id.js';
import { miLocalStorage } from '@/local-storage.js';

export type HistoryKind = 'views' | 'searches';
export type HistoryEntry = { value: string; time: number; id?: string };
type HistoryState = { enabled: boolean; items: HistoryEntry[] };
const limits = { views: 100, searches: 20 };

export function canRemember(note: entities.Note): boolean {
	return note.visibility === 'public' && !note.isHidden && !note.deletedAt && !note.hasReplyVisibleContent
		&& note.cw == null && !note.files?.some(file => file.isSensitive) && !note.channel?.isSensitive
		&& (!note.renoteId || (!!note.renote && canRemember(note.renote)));
}

export function normalizeQuery(input: string) {
	return input.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}

function valid(kind: HistoryKind, value: string) {
	if (kind === 'views') return /^[a-zA-Z0-9_-]{1,64}$/.test(value);
	return value.length > 0 && value.length <= 100 && !/https?:\/\//i.test(value);
}

export function localHistory(userId: string, kind: HistoryKind) {
	const key = `communityHistory:${userId}:${kind}` as const;

	function read(): HistoryState {
		const raw = miLocalStorage.getItemAsJson(key);
		const seen = new Set<string>();
		const items = Array.isArray(raw?.items) ? raw.items.filter((item: HistoryEntry) =>
			typeof item?.value === 'string' && valid(kind, item.value) && Number.isSafeInteger(item.time) && Number.isFinite(new Date(item.time).getTime()),
		).filter((item: HistoryEntry) => {
			if (kind !== 'views') return true;
			if (seen.has(item.value)) return false;
			seen.add(item.value);
			return true;
		}).slice(0, limits[kind]) : [];
		return { enabled: raw?.enabled !== false, items };
	}

	function forget(ids: Set<string>) {
		if (kind !== 'views' || !ids.size) return;
		const key = `feedSeen:${userId}` as const;
		const feed = miLocalStorage.getItemAsJson(key);
		if (!Array.isArray(feed?.ids) || !Array.isArray(feed.times)) return;
		const times = feed.times.filter((_: number, index: number) => !ids.has(feed.ids[index]));
		miLocalStorage.setItemAsJson(key, { ...feed, anchor: ids.has(feed.anchor) ? undefined : feed.anchor, ids: feed.ids.filter((id: string) => !ids.has(id)), times });
	}

	function update(change: (state: HistoryState) => void): HistoryState {
		const state = read();
		change(state);
		miLocalStorage.setItemAsJson(key, state);
		return state;
	}

	return {
		key, read,
		add(value: string) {
			const state = read();
			if (!state.enabled || !valid(kind, value)) return state;
			return update(next => {
				if (!next.enabled) return;
				const same = (entry: HistoryEntry) => kind === 'searches'
					? normalizeQuery(entry.value).toLowerCase() === normalizeQuery(value).toLowerCase()
					: entry.value === value;
				const item: HistoryEntry = { value, time: Date.now() };
				if (kind === 'searches') item.id = next.items.find(same)?.id ?? randomId();
				next.items = [item, ...next.items.filter(entry => !same(entry))].slice(0, limits[kind]);
			});
		},
		remove: (value: string) => update(state => {
			forget(new Set([value]));
			state.items = state.items.filter(item => item.value !== value);
		}),
		removeEntries: (entries: readonly HistoryEntry[]) => update(state => {
			// A second tab may have revisited the same post during confirmation.
			const selected = new Map(entries.map(entry => [entry.value, entry.time]));
			forget(new Set(state.items.filter(entry => selected.get(entry.value) === entry.time).map(entry => entry.value)));
			state.items = state.items.filter(entry => selected.get(entry.value) !== entry.time);
		}),
		toggle: () => update(state => {
			state.enabled = !state.enabled;
			if (!state.enabled && kind === 'views') miLocalStorage.removeItem(`feedSeen:${userId}`);
			// A later opt-in must not reactivate old browser history entries.
			if (!state.enabled && kind === 'searches') state.items = state.items.map(({ value, time }) => ({ value, time }));
		}),
		clear() {
			// Allow recovery even if a previous storage entry is corrupt.
			let enabled = false;
			try {
				enabled = read().enabled;
			} catch {
				// Do not silently resume recording.
			}
			if (kind === 'views') miLocalStorage.removeItem(`feedSeen:${userId}`);
			const state = { enabled, items: [] };
			miLocalStorage.setItemAsJson(key, state);
			return state;
		},
	};
}

export function viewedPosts(userId: string | undefined) {
	try {
		const history = userId ? localHistory(userId, 'views').read() : null;
		if (!userId || !history?.enabled) return new Set<string>();
		const viewed = new Set(history.items.map(item => item.value));
		const impressions = miLocalStorage.getItemAsJson(`feedSeen:${userId}`)?.ids;
		if (Array.isArray(impressions)) {
			for (const id of impressions) if (typeof id === 'string') viewed.add(id);
		}
		return viewed;
	} catch {
		return new Set<string>();
	}
}
