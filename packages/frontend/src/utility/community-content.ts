/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { discussionScore } from '@/utility/community-growth.js';
import type { IPaginator } from '@/utility/paginator.js';
import { miLocalStorage } from '@/local-storage.js';

// Match the API's maxLength (Unicode code points). Selection offsets still use UTF-16.
export function postTextLength(text: string): number {
	return Array.from(text).length;
}

// Only link an explicit, unambiguous topic. Never guess a work or merge seasons.
export function discussionTopic(tags: readonly string[]) {
	if (tags.some(tag => /_ep\d+$/iu.test(tag))) return null;
	const specific = [...new Set(tags.filter(tag => tag && !/(?:资讯|新闻)$|^(?:电影|番剧|游戏|动漫|动画|漫画)$/u.test(tag)))];
	return specific.length === 1 ? specific[0] : null;
}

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

type Comment = Parameters<typeof discussionScore>[0];

// The selected reply has its own loading, missing and error states. Never
// fall back to an older copy from the paginated list in any of those states.
export function otherComments<T extends { id: string }>(items: readonly T[], selectedId?: string) {
	return selectedId ? items.filter(item => item.id !== selectedId) : items;
}

export function orderComments<T extends Comment>(items: readonly T[], hot: boolean) {
	if (!hot) return items;
	// A long back-and-forth should not bury independently appreciated comments.
	const score = (item: T) => item.reactionCount + (item.hasReplyVisibleContent ? 0 : Math.min(3, item.repliesCount));
	return items.toSorted((a, b) => score(b) - score(a));
}

export function appendTopics(text: string, input: string) {
	const tags = input.trim().split(/\s+/u).map(tag => tag.replace(/^[#＃]/u, '').replace(/[#＃]$/u, '')).filter(Boolean);
	if (!tags.length) return text;
	return text + (/\S$/u.test(text) ? ' ' : '') + tags.map(tag => '#' + tag).join(' ');
}

export function isTallImage({ width, height }: { width?: number | null; height?: number | null }) {
	return width != null && height != null && width > 0 && Number.isFinite(height) && height >= width * 2;
}

// Once the last visible entry is removed, the pager has no cursor or
// "Load more" button. Refill from the first remaining record in that case.
export function removeActivityNote(paginator: Pick<IPaginator<{ note: { id: string } }>, 'items' | 'removeItem' | 'canFetchOlder' | 'canFetchNewer' | 'order' | 'reload'>, noteId: string) {
	const item = paginator.items.value.find(entry => entry.note.id === noteId);
	if (!item) return;
	paginator.removeItem(item.id);
	const more = paginator.order.value === 'oldest' ? paginator.canFetchNewer : paginator.canFetchOlder;
	if (!paginator.items.value.length && more.value) void paginator.reload();
}

export function replyLocation(parentId: string, id: string) {
	return '/notes/' + encodeURIComponent(parentId) + '/replies?comment=' + encodeURIComponent(id);
}
