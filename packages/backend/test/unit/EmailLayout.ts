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

test.each(['zh-CN', 'zh-TW', 'en-US', 'ja-JP'])('localized signup and reset messages are usable before login in %s', lang => {
	const link = site.url + '/test';
	for (const mail of [createSignupEmail(link, lang), createPasswordResetEmail(link, 'summer', lang)]) {
		const html = renderEmailLayout({ ...site, ...mail });
		expect(html).not.toContain('/settings/email');
		expect(mail.text).toContain('30');
		expect(parse(html).querySelector('.fallback')?.text).toBe(link);
	}
	expect(renderEmailLayout({ ...site, ...createEmailVerificationEmail(link, lang) })).toContain('/settings/email');
});

test.each(['zh-CN', 'zh-TW', 'en-US', 'ja-JP'])('only the welcome message has decorative stars in %s', lang => {
	const link = site.url + '/test';
	const welcome = createSignupEmail(link, lang);
	const doc = parse(renderEmailLayout({ ...site, ...welcome }));
	expect(doc.querySelectorAll('.stars[aria-hidden="true"]')).toHaveLength(2);
	expect(doc.querySelector('img')?.getAttribute('alt')).toBe(site.name);
	expect(doc.querySelector('h1')?.text).toBe(welcome.subject);
	expect(welcome.text).not.toMatch(/[✦✧]/);
	const reset = createPasswordResetEmail(link, 'summer', lang);
	const security = parse(renderEmailLayout({ ...site, ...reset }));
	expect(security.querySelector('.stars')).toBeNull();
	expect(security.querySelector('.hint')?.text).toContain('30');
	expect(security.querySelector('.action')?.getAttribute('href')).toBe(link);
});
