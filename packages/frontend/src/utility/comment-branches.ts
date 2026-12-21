/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type Reply = { id: string; replyId?: string | null };

// Follow the selected reply's ancestors and descendants, excluding sibling discussions.
export function conversationPath<T extends Reply>(items: readonly T[], selected: string) {
	const byId = new Map(items.map(item => [item.id, item]));
	const children = new Map<string, string[]>();
	for (const item of items) {
		if (!item.replyId) continue;
		const ids = children.get(item.replyId) ?? [];
		ids.push(item.id);
		children.set(item.replyId, ids);
	}
	const keep = new Set<string>();
	const stack = [selected];
	while (stack.length) {
		const id = stack.pop()!;
		if (keep.has(id)) continue;
		keep.add(id);
		for (const child of children.get(id) ?? []) stack.push(child);
	}
	let parent = byId.get(selected)?.replyId;
	while (parent && !keep.has(parent)) {
		keep.add(parent);
		parent = byId.get(parent)?.replyId;
	}
	return items.filter(item => keep.has(item.id));
}
