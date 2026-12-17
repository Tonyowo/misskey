/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'misskey-js';

export type ChatConversationFilter = 'all' | 'unread' | 'direct' | 'group';

export type ChatHistoryItem = {
	id: string;
	message: Misskey.entities.ChatMessage & {
		hasUnreadMention?: boolean;
		mentionMessageId?: string | null;
	};
	other: Misskey.entities.ChatMessage['fromUser'] | Misskey.entities.ChatMessage['toUser'] | null;
	isMe: boolean;
};

export type ChatHistoryStats = {
	all: number;
	unread: number;
	direct: number;
	group: number;
};

export function filterChatHistoryItems(items: ChatHistoryItem[], filter: ChatConversationFilter): ChatHistoryItem[] {
	switch (filter) {
		case 'unread':
			return items.filter(item => item.message.isRead === false);
		case 'direct':
			return items.filter(item => item.message.toRoomId == null);
		case 'group':
			return items.filter(item => item.message.toRoomId != null);
		case 'all':
		default:
			return items;
	}
}

export function getChatHistoryStats(items: ChatHistoryItem[]): ChatHistoryStats {
	return {
		all: items.length,
		unread: items.filter(item => item.message.isRead === false).length,
		direct: items.filter(item => item.message.toRoomId == null).length,
		group: items.filter(item => item.message.toRoomId != null).length,
	};
}

export function conversationKey(item: ChatHistoryItem) {
	return item.message.toRoomId ? 'room:' + item.message.toRoomId : 'user:' + item.other?.id;
}

export function pinnedFirst(items: ChatHistoryItem[], pins: readonly string[]) {
	const keys = new Set(pins);
	return items.toSorted((a, b) => Number(keys.has(conversationKey(b))) - Number(keys.has(conversationKey(a))));
}

// The cursor is the last conversation's latest message, not a timestamp.
// Older servers ignore untilId, so stop if the cursor fails to advance.
export async function collectChatHistory(
	request: (untilId?: string) => Promise<Misskey.entities.ChatMessage[]>,
	owner: string,
	active: () => boolean,
) {
	const conversations = new Map<string, Misskey.entities.ChatMessage>();
	let cursor: string | undefined;
	while (active()) {
		const page = await request(cursor);
		for (const message of page) {
			const other = message.fromUserId === owner ? message.toUserId : message.fromUserId;
			const key = message.toRoomId ? 'room:' + message.toRoomId : 'user:' + other;
			if (!conversations.has(key)) conversations.set(key, message);
		}
		const last = page.at(-1)?.id;
		if (page.length < 100 || !last || (cursor && last >= cursor)) break;
		cursor = last;
	}
	return [...conversations.values()];
}
