/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const essayTag = '酷评长评';

export function essayQuery(tag?: string) {
	return {
		query: [tag ? [essayTag, tag] : [essayTag]],
		publicOnly: true,
		reply: false,
		renote: false,
	};
}

export function essayFooter(tag: string, link: string) {
	return '\n\n#' + essayTag + ' #' + tag + '\n' + link;
}

// Store the complete post so the regular draft box can publish it too.
export function withEssayFooter(body: string, footer?: string) {
	return footer && body.trim() && !body.endsWith(footer) ? body + footer : body;
}

export function essayBody(text: string, footer?: string) {
	return footer && text.endsWith(footer) ? text.slice(0, -footer.length) : text;
}

export function discussionQuery(tag: string) {
	return { query: [[tag]], publicOnly: true, reply: false, renote: false };
}

export function isEssay(tags?: readonly string[]) {
	return tags?.includes(essayTag) ?? false;
}

// Keep the complete text readable in the regular draft box and older clients.
export function essayText(title: string, body: string) {
	return title.trim() ? title + '\n\n' + body : body;
}

export function restoreEssay(text: string, footer?: string, title?: string) {
	const body = essayBody(text, footer);
	const prefix = title && footer ? essayText(title, '') : '';
	return prefix && body.startsWith(prefix)
		? { title, body: body.slice(prefix.length) }
		: { title: '', body };
}

// Only exclude the generated share format. A question may cite a review.
export function isReviewShare(text: string | null | undefined, link: string) {
	return !!text?.startsWith('《') && text.split('\n').some(line => line.startsWith('[') && line.includes('](' + link + '?review=') && line.endsWith(')'));
}

type Review = { reviewId: string; updatedAt: string };
type Essay = { id: string; createdAt: string };

export function appendUnique<T>(current: T[], incoming: T[], key: (row: T) => string) {
	const seen = new Set(current.map(key));
	return current.concat(incoming.filter(row => {
		const id = key(row);
		if (seen.has(id)) return false;
		seen.add(id);
		return true;
	}));
}

// Only emit the known prefix. When a source runs out, the unseen head
// could precede every remaining item in the other buffer.
export function reviewFeed<R extends Review, E extends Essay>(reviews: R[], essays: E[], hot: boolean, focus?: R, moreReviews = false, moreEssays = false) {
	const items: ({ key: string; review: R; note: null } | { key: string; review: null; note: E })[] = [];
	let i = 0;
	let j = 0;
	if (focus && reviews[0] === focus) {
		items.push({ key: 'review:' + focus.reviewId, review: focus, note: null });
		i++;
	}
	const pinned = i;
	while (i < reviews.length || j < essays.length) {
		// Popular ratings count participants and posts count interactions.
		// Interleave by rank rather than comparing incompatible totals.
		const takeReview = hot ? i - pinned <= j :
			!essays[j] || (!!reviews[i] && reviews[i].updatedAt >= essays[j].createdAt);
		if (hot) {
			if (takeReview && !reviews[i] && moreReviews) break;
			if (!takeReview && !essays[j] && moreEssays) break;
		} else if ((!reviews[i] && moreReviews) || (!essays[j] && moreEssays)) break;
		if (reviews[i] && (takeReview || !essays[j])) {
			const review = reviews[i++];
			items.push({ key: 'review:' + review.reviewId, review, note: null });
		} else {
			const note = essays[j++];
			items.push({ key: 'essay:' + note.id, review: null, note });
		}
	}
	return { items, needReviews: moreReviews && i === reviews.length, needEssays: moreEssays && j === essays.length };
}
