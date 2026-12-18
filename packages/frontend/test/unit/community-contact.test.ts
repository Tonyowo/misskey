/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { communityContact } from '@/utility/community-contact.js';

test('keeps only distinct community contacts', () => {
	expect(communityContact({ maintainerEmail: ' a@example.org ', inquiryUrl: 'mailto:A@example.org', feedbackUrl: 'https://github.com/misskey-dev/misskey/issues' }))
		.toEqual({ email: 'a@example.org', inquiry: null, feedback: null });
	expect(communityContact({ inquiryUrl: 'https://example.org', feedbackUrl: 'https://example.org/' }))
		.toEqual({ email: '', inquiry: 'https://example.org/', feedback: null });
});

test('skips malformed or unsafe destinations and preserves custom feedback', () => {
	expect(communityContact({ inquiryUrl: 'javascript:void(0)', feedbackUrl: 'bad' })).toEqual({ email: '', inquiry: null, feedback: null });
	const template = 'mailto:help@example.org?subject=Feedback';
	expect(communityContact({ maintainerEmail: 'help@example.org', inquiryUrl: template }).inquiry).toBe(template);
	expect(communityContact({ feedbackUrl: 'mailto:help@example.org' }).feedback).toBe('mailto:help@example.org');
});
