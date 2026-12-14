/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { miLocalStorage } from '@/local-storage.js';

export function recentTopics(userId: string, append: string[] = []): string[] {
	try {
		const key = `recentTopics:${userId}` as const;
		const saved: unknown = miLocalStorage.getItemAsJson(key);
		const history = Array.isArray(saved) ? saved.filter(value => typeof value === 'string') : [];
		const topics = [...new Set([...append, ...history])].slice(0, 20);
		if (append.length) miLocalStorage.setItemAsJson(key, topics);
		return topics;
	} catch {
		return [];
	}
}

type Comment = { reactionCount: number; repliesCount: number };

export function orderComments<T extends Comment>(items: readonly T[], hot: boolean) {
	if (!hot) return items;
	return items.toSorted((a, b) => (b.reactionCount + b.repliesCount) - (a.reactionCount + a.repliesCount));
}

export function appendTopics(text: string, input: string) {
	const tags = input.trim().split(/\s+/u).map(tag => tag.replace(/^[#＃]/u, '').replace(/[#＃]$/u, '')).filter(Boolean);
	if (!tags.length) return text;
	return text + (/\S$/u.test(text) ? ' ' : '') + tags.map(tag => '#' + tag).join(' ');
}

export function isTallImage({ width, height }: { width?: number | null; height?: number | null }) {
	return !!width && !!height && height >= width * 2;
}
