/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type Post = { id: string; userId: string; tags?: string[]; text?: string | null };
type TimedPost = Post & {
	createdAt: string; repliesCount: number;
	user?: { isBot?: boolean; verification?: { kind: string } | null };
	replyId?: string | null; renoteId?: string | null; hasReplyVisibleContent?: boolean;
};
const day = 86400000;

// Keep explicit subscriptions useful even when a formerly active topic goes quiet.
export function rankInterests<T extends TimedPost>(posts: T[], subscriptions: readonly string[], participated: readonly string[], now = Date.now()) {
	const preferred = new Set(subscriptions);
	const recent = new Set(participated);

	function score(post: T) {
		const tags = post.tags ?? [];
		const affinity = tags.some(tag => preferred.has(tag)) ? 3 : tags.some(tag => recent.has(tag)) ? 1 : 0;
		const age = Math.max(0, (now - Date.parse(post.createdAt)) / day);
		// Only boost original contributions to an existing interest, never gated replies.
		const peer = affinity > 0 && post.user && !post.user.isBot && post.user.verification?.kind !== 'official' &&
			!post.replyId && !post.renoteId && !post.hasReplyVisibleContent && age < 7;
		const conversation = post.hasReplyVisibleContent ? 0 : Math.min(2, Math.log2(1 + post.repliesCount));
		return (2 + affinity + conversation + (peer && post.repliesCount === 0 ? 1 : 0)) / (1 + age / 3);
	}

	return posts.map(post => ({ post, score: score(post) })).sort((a, b) => b.score - a.score).map(row => row.post);
}

type Options = { displayed?: readonly Post[]; hidden?: readonly string[]; viewed?: Set<string>; limit: number };

function keys(post: Post) {
	const text = (post.text ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
	const result = ['id:' + post.id];
	if (text.length >= 32) result.push('text:' + text);
	const links = text.match(/https?:\/\/[^\s<>]+/giu);
	if (links?.length === 1) {
		try {
			const url = new URL(links[0]);
			for (const key of [...url.searchParams.keys()]) {
				if (/^(utm_.+|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
			}
			if (url.pathname !== '/' || url.search) result.push('url:' + url.href);
		} catch { /* Ignore malformed links. */ }
	}
	return result;
}

// Keep the API's order within each group. Only promote alternatives when available.
export function discussionPicks<T extends Post>(pool: readonly T[], { displayed = [], hidden = [], viewed, limit }: Options): T[] {
	const excluded = new Set(hidden);
	const seen = new Set(displayed.flatMap(keys));
	const pending = pool.map(post => ({
		post, keys: keys(post), tags: post.tags?.map(tag => tag.normalize('NFKC').toLowerCase()) ?? [],
	})).filter(row => !row.tags.some(tag => excluded.has(tag) || excluded.has(tag.replace(/_ep[1-9][0-9]{0,3}$/u, ''))))
		.sort((a, b) => Number(!!viewed?.has(a.post.id)) - Number(!!viewed?.has(b.post.id)))
		.filter(row => {
			if (row.keys.some(key => seen.has(key))) return false;
			for (const key of row.keys) seen.add(key);
			return true;
		});
	const result: T[] = [];
	while (pending.length && result.length < limit) {
		const last = result.at(-1);
		const cost = (row: typeof pending[number]) => (viewed?.has(row.post.id) ? 4 : 0) +
			(row.post.userId === last?.userId ? 2 : 0) + (row.tags.some(tag => last?.tags?.includes(tag)) ? 1 : 0);
		const best = pending.reduce((a, b) => cost(a) <= cost(b) ? a : b);
		result.push(best.post);
		pending.splice(pending.indexOf(best), 1);
	}
	return result;
}

// Snapshot only loaded posts. Never imply that this is a complete unread count.
export function catchUp<T extends TimedPost>(notes: T[], lastVisit: number, viewed: Set<string>, hidden: string[], now = Date.now()) {
	if (!Number.isSafeInteger(lastVisit) || now - lastVisit < day / 2) return [];
	const since = Math.max(lastVisit, now - 7 * day);
	const unread = notes.filter(post => !viewed.has(post.id) && Date.parse(post.createdAt) > since && Date.parse(post.createdAt) <= now);
	if (unread.length < 5) return [];
	const displayed = notes.slice(0, 2);
	const discussions = rankInterests(unread.filter(post => post.repliesCount > 0), [], [], now);
	return discussionPicks(discussions, { displayed, hidden, limit: 2 });
}

type Desk = { host: string | null; username: string; verification?: { kind: string } | null };
export function isEditorial(user: Desk) {
	return !user.host && user.verification?.kind === 'official' && ['movie', 'anime', 'game'].includes(user.username.toLowerCase());
}

// The plaza stays chronological. Offer a compact discussion panel only on an editorial streak.
export function editorialRun(notes: readonly { user: Desk; renoteId?: string | null; replyId?: string | null }[]) {
	return notes.length >= 4 && notes.slice(0, 4).every(n => isEditorial(n.user) && !n.renoteId && !n.replyId);
}

// Merge by position, not raw reaction counts. The two sources have different scoring scales.
export function recommendationFeed<T extends Post>(popular: T[], discussions: T[], preferences: { interests: string[]; hidden: string[]; viewed: Set<string>; reduced?: Set<string> }, subscribed: T[] = []) {
	const interests = new Set(preferences.interests);
	const base = (tag: string) => tag.replace(/_ep[1-9][0-9]{0,3}$/u, '');
	const matches = (tag: string, values?: Set<string>) => {
		const name = tag.normalize('NFKC').toLowerCase();
		return values?.has(name) || values?.has(base(name));
	};
	const ranked = [popular, discussions].flatMap((list, source) => list.map((post, index) => {
		const affinity = post.tags?.some(tag => matches(tag, interests));
		const reduce = post.tags?.some(tag => matches(tag, preferences.reduced));
		return { post, rank: index * (source ? 3 : 1) + source - (affinity ? 5 : 0) + (reduce ? 80 : 0) };
	})).sort((a, b) => a.rank - b.rank);
	// Supplement sparse charts without crowding out community discussions.
	const primary = ranked.map(row => row.post);
	const extra = discussionPicks(subscribed.filter(post => !preferences.viewed.has(post.id) &&
		!post.tags?.some(tag => matches(tag, preferences.reduced))), {
		displayed: primary, hidden: preferences.hidden, limit: 3,
	});
	for (const [index, post] of extra.entries()) primary.splice(2 + index * 4, 0, post);
	return discussionPicks(primary, { ...preferences, limit: 60 });
}
