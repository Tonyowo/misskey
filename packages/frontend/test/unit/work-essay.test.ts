/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { appendUnique, discussionQuery, isEssay, isReviewShare, reviewFeed, essayBody, essayText, restoreEssay, essayFooter, essayQuery, withEssayFooter } from '@/utility/work-essay.js';

test('only public originals, with both tags required on a work page', () => {
	expect(essayQuery('三体')).toEqual({ query: [['酷评长评', '三体']], publicOnly: true, reply: false, renote: false });
	expect(essayQuery().query).toEqual([['酷评长评']]);
});

test('drafts retain the work link across repeated saves without touching prose', () => {
	const link = 'https://example.com/works/1';
	const footer = essayFooter('三体', link);
	const body = '标题\n\n正文 #三体\n';
	const saved = withEssayFooter(body, footer);
	expect(saved).toBe(body + '\n\n#酷评长评 #三体\n' + link);
	expect(withEssayFooter(saved, footer)).toBe(saved);
	expect(essayBody(saved, footer)).toBe(body);
	expect(essayBody(saved, essayFooter('其他', link))).toBe(saved);
	expect(essayBody(saved)).toBe(saved);
	expect(withEssayFooter(body)).toBe(body);
	expect(withEssayFooter('  ', footer)).toBe('  ');
});

test('discussion uses public originals for this work and excludes long reviews', () => {
	expect(discussionQuery('星际穿越')).toEqual({ query: [['星际穿越']], publicOnly: true, reply: false, renote: false });
	expect(isEssay(['星际穿越', '酷评长评'])).toBe(true);
	expect(isEssay(['星际穿越', '长评'])).toBe(false);
	expect(isEssay(undefined)).toBe(false);
});

test('a separate essay title round-trips without interpreting a legacy first line as a title', () => {
	const footer = essayFooter('星际穿越', '/works/1');
	const title = '时间的声音';
	const body = '第一行\n\n第二段';
	const saved = withEssayFooter(essayText(title, body), footer);
	expect(restoreEssay(saved, footer, title)).toEqual({ title, body });
	expect(restoreEssay(saved, footer).body).toBe(title + '\n\n' + body);
	expect(restoreEssay(saved, undefined, title).body).toBe(saved);
	expect(restoreEssay(saved, footer, 'old').title).toBe('');
	expect(restoreEssay(withEssayFooter(essayText(title, ''), footer), footer, title)).toEqual({ title, body: '' });
	expect(essayText('   ', body)).toBe(body);
});

test('shares of a review stay out of discussion without hiding ordinary questions', () => {
	const link = 'https://example.com/works/1';
	const share = '《A》 ★ 9.0\n内容\n[查看评价](' + link + '?review=id)';
	expect(isReviewShare(share, link)).toBe(true);
	expect(isReviewShare(share, link + '2')).toBe(false);
	expect(isReviewShare('你怎么看？' + share, link)).toBe(false);
	expect(isReviewShare(null, link)).toBe(false);
});

test('mixed reviews sort across formats and keep a notification target first', () => {
	const short = { reviewId: '1', updatedAt: '2026-01-01', likes: 2, replies: 1 };
	const note = { id: '1', createdAt: '2026-01-02', searchScore: 2 };
	expect(reviewFeed([short], [note], false).items.map(x => x.key)).toEqual(['essay:1', 'review:1']);
	expect(reviewFeed([short], [note], true).items[0].review).toBe(short);
	expect(reviewFeed([short], [note], false, short).items[0].review).toBe(short);
});

test.each([false, true])('mixed pagination preserves all previous keys, hot=%s', hot => {
	for (const [n, m] of [[0, 19], [42, 0], [21, 9], [81, 63], [7, 87], [80, 2]]) {
		const reviews = Array.from({ length: n }, (_, i) => ({ reviewId: String(i), updatedAt: String(999 - i * 2) }));
		const essays = Array.from({ length: m }, (_, i) => ({ id: String(i), createdAt: String(999 - i * 3) }));
		const full = reviewFeed(reviews, essays, hot).items;
		let a = 20;
		let b = 8;
		for (let step = 0; step < 30; step++) {
			const page = reviewFeed(reviews.slice(0, a), essays.slice(0, b), hot, undefined, a < n, b < m);
			expect(page.items).toEqual(full.slice(0, page.items.length));
			if (!page.needReviews && !page.needEssays) {
				expect(page.items).toHaveLength(n + m);
				break;
			}
			if (page.needReviews) a += 20;
			if (page.needEssays) b += 8;
			expect(step).toBeLessThan(29);
		}
	}
});

test('overlap, duplicate rows and empty filtered pages', () => {
	expect(appendUnique(['a'], ['a', 'b', 'b'], id => id)).toEqual(['a', 'b']);
	const row = { reviewId: 'a', updatedAt: '2026' };
	expect(reviewFeed([row], [], false, undefined, false, true).items).toEqual([]);
	expect(reviewFeed([row], [], false, row, false, true).items[0].review).toBe(row);
});
