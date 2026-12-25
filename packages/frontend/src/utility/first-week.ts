/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { miLocalStorage } from '@/local-storage.js';
import { isLikeReaction } from '@/utility/like-reaction.js';

type Account = { id: string; createdAt: string };
type Hint = 'published' | 'reply' | 'like' | 'topics';

export function weekDay(account: Account | null, now = Date.now()) {
	const day = account ? Math.floor((now - Date.parse(account.createdAt)) / 86400000) : -1;
	return day >= 0 && day < 7 ? day : -1;
}

export function canGuide(account: Account | null, hint: Hint) {
	if (!account || weekDay(account) < 0) return false;
	try {
		return !miLocalStorage.getItem(`weekHint:${account.id}:${hint}`);
	} catch {
		return false;
	}
}

export function finishGuide(account: Account, hint: Hint) {
	try {
		miLocalStorage.setItem(`weekHint:${account.id}:${hint}`, '1');
	} catch { /* A storage restriction must not interrupt posting or marking notifications read. */ }
}

export function interactionKind(item: entities.Notification, id: string) {
	if (item.type === 'reply' && item.note.replyId && item.user.id !== id && !item.note.isHidden) return 'reply';
	if (item.type === 'reaction' && item.user.id !== id && !item.note.isHidden && isLikeReaction(item.reaction)) return 'like';
	return null;
}

export function dailyTopics(tags: readonly string[], hidden: readonly string[], day: number) {
	if (day < 0) return [];
	const eligible = tags.filter(tag => !hidden.includes(tag) && !hidden.includes(tag.replace(/_ep[1-9][0-9]{0,3}$/u, '')));
	const start = eligible.length > 3 ? day * 3 % eligible.length : 0;
	return eligible.slice(start).concat(eligible.slice(0, start)).slice(0, 3);
}

// The receipt must never reveal protected topics or suggest a different episode.
export function receiptTopic(note: Pick<entities.Note, 'tags' | 'visibility' | 'cw' | 'isHidden' | 'hasReplyVisibleContent'>, hidden: readonly string[]) {
	if (note.visibility !== 'public' || note.cw != null || note.isHidden || note.hasReplyVisibleContent ||
		note.tags?.some(tag => /_ep\d+$/iu.test(tag))) return null;
	const tags = [...new Set(note.tags ?? [])];
	return tags.length === 1 && !hidden.includes(tags[0]) ? tags[0] : null;
}
