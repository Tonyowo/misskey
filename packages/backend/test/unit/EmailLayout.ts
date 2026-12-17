/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { parse } from 'node-html-parser';
import { renderEmailLayout } from '@/core/email/EmailLayout.js';
import { createSignupEmail, createEmailVerificationEmail, createPasswordResetEmail, createAbuseReportEmail } from '@/core/email/EmailTemplates.js';

const site = { name: 'WowCool', url: 'https://example.test', host: 'example.test', logo: 'cid:instance-logo' };

test.each([createSignupEmail, createEmailVerificationEmail, createPasswordResetEmail])('links survive sanitization and CSS inlining', factory => {
	const url = site.url + '/verify/a?b=1&c=2';
	const email = factory(url);
	const html = renderEmailLayout({ ...site, ...email });
	const document = parse(html);
	expect(document.querySelector('.action')?.getAttribute('style')).toContain('48px');
	expect(document.querySelector('.action')?.getAttribute('href')).toBe(url);
	expect(document.querySelector('.fallback')?.text).toBe(url);
	expect(document.querySelector('img')?.getAttribute('src')).toBe(site.logo);
	expect(html).toContain('prefers-color-scheme');
	expect(email.text).toContain(url);
});

test('untrusted report content cannot override the email or run scripts', () => {
	const email = createAbuseReportEmail('<script>bad()</script><a href="javascript:bad()" onclick="bad()">举报</a>', '举报');
	const html = renderEmailLayout({ ...site, ...email });
	expect(html).not.toContain('bad()');
	expect(parse(html).querySelector('blockquote')?.text).toBe('举报');
});

test.each([
	['zh-Hans', 'zh-CN'],
	['zh-Hant-HK,zh;q=0.9', 'zh-TW'],
	['en-GB', 'en-US'],
	['ja', 'ja-JP'],
	['de-DE', 'en-US'],
])('renders localized account mail for %s', (preference, expected) => {
	const url = site.url + '/activate?token=abc&code=xyz';
	const mail = createSignupEmail(url, preference);
	const doc = parse(renderEmailLayout({ ...site, ...mail }));
	expect(doc.querySelector('html')?.getAttribute('lang')).toBe(expected);
	expect(mail.lang).toBe(expected);
	expect(mail.text).toContain(doc.querySelector('.action')?.text);
	expect(mail.text).toContain(url);
	expect(mail.subject).not.toMatch(/[{}]/);
});
