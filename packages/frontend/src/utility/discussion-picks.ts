/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type Post = { id: string; userId: string; tags?: string[]; text?: string | null };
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
