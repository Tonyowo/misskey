/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { essayBody, essayFooter, essayQuery, withEssayFooter } from '@/utility/work-essay.js';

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
