/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onDeactivated, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { miLocalStorage } from '@/local-storage.js';
import { $i } from '@/i.js';

const day = 86400000;
const kinds = ['post', 'topic', 'phrase', 'author', 'message'] as const;
export type HideTarget = { kind: typeof kinds[number]; value: string; author?: string };
export type HideRule = HideTarget & { until: number };

function normalize(value: string) {
	return value.normalize('NFKC').trim().toLowerCase();
}

function valid(rule: HideRule) {
	return kinds.includes(rule?.kind) && typeof rule.value === 'string' && !!rule.value.trim() &&
		Number.isSafeInteger(rule.until) && rule.until > Date.now();
}

export function createHideList(account: string) {
	const key = `temporaryHide:${account}` as const;
	const rules = shallowRef<HideRule[]>([]);
	let timer: number | undefined;

	function read(): HideRule[] {
		const raw = miLocalStorage.getItemAsJson(key);
		return Array.isArray(raw) ? raw.filter(valid) : [];
	}

	function apply(next: HideRule[]) {
		window.clearTimeout(timer);
		rules.value = next;
		if (next.length) {
			const until = Math.min(...next.map(rule => rule.until));
			timer = window.setTimeout(refresh, Math.min(7 * day, Math.max(0, until - Date.now())));
		}
	}

	function refresh() {
		try {
			const raw = miLocalStorage.getItemAsJson(key);
			const active = Array.isArray(raw) ? raw.filter(valid) : [];
			if (Array.isArray(raw) && active.length !== raw.length) write(active);
			else apply(active);
		} catch {
			apply(rules.value.filter(valid));
		}
	}

	function write(next: HideRule[]) {
		if (next.length) miLocalStorage.setItemAsJson(key, next);
		else miLocalStorage.removeItem(key);
		apply(next);
	}

	refresh();
	return {
		key, rules, refresh,
		add(target: HideTarget) {
			const value = target.kind === 'phrase' || target.kind === 'topic' ? normalize(target.value) : target.value;
			const rule = { ...target, value, until: Date.now() + (target.kind === 'phrase' ? day : 7 * day) };
			if (!valid(rule)) throw new Error('Invalid hide rule');
			write([rule, ...read().filter(item => item.kind !== rule.kind || item.value !== rule.value)]);
			return rule;
		},
		remove(rule: HideRule) {
			write(read().filter(item => item.kind !== rule.kind || item.value !== rule.value || item.until !== rule.until));
		},
	};
}

let local: ReturnType<typeof createHideList> | undefined;

export function hideList() {
	if (!local && $i) {
		const list = local = createHideList($i.id);
		window.addEventListener('storage', event => {
			if (event.key == null || event.key === list.key) list.refresh();
		});
		window.addEventListener('focus', list.refresh);
	}
	return local;
}

export function matchHiddenNote(note: Pick<entities.Note, 'userId' | 'cw' | 'text' | 'tags' | 'id' | 'renote'>, account: string, rules: readonly HideRule[]) {
	if (!rules.length) return undefined;
	// Replies have their own MkNoteSub placeholder. Cover both direct quotes and re-shared quotes.
	for (const item of [note, note.renote, note.renote?.renote]) {
		if (!item || item.userId === account) continue;
		let text: string | undefined;
		const match = rules.find(rule => {
			switch (rule.kind) {
				case 'post': return item.id === rule.value;
				case 'author': return item.userId === rule.value;
				case 'topic': return item.tags?.some(tag => normalize(tag) === rule.value);
				case 'phrase':
					text ??= normalize((item.cw ?? '') + '\n' + (item.text ?? ''));
					return text.includes(rule.value);
				case 'message': return false;
			}
		});
		if (match) return match;
	}
	return undefined;
}

export function useTemporaryHide(target: () => entities.Note | string | null) {
	const revealed = shallowRef<HideRule>();
	const list = hideList();
	const match = computed(() => {
		if (!list || !$i) return undefined;
		const item = target();
		if (!item) return undefined;
		return typeof item === 'string'
			? list.rules.value.find(rule => rule.kind === 'message' && rule.value === item)
			: matchHiddenNote(item, $i.id, list.rules.value);
	});
	const hidden = computed(() => {
		const prev = revealed.value;
		const rule = match.value;
		if (prev && rule && prev.kind === rule.kind && prev.value === rule.value && prev.until === rule.until) return undefined;
		return rule;
	});
	if (list) {
		const reset = () => { revealed.value = undefined; };
		onDeactivated(reset);
		watch(() => {
			const item = target();
			return typeof item === 'string' ? item : item?.id;
		}, reset);
	}
	return { hidden, reveal: () => { revealed.value = match.value; } };
}
