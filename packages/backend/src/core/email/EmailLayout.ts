/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { mailLocales } from 'i18n/community';
import { mailLanguage } from './EmailTemplates.js';
import juice from 'juice';
import sanitizeHtml from 'sanitize-html';
import { escapeHtml } from '@/misc/escape-html.js';

export function renderEmailLayout(options: {
	lang?: string;
	name: string;
	url: string;
	host: string;
	logo: string;
	subject: string;
	html: string;
}) {
	const { name, url, host, logo, subject } = options;
	const lang = mailLanguage(options.lang);
	const t = mailLocales[lang];
	const welcome = subject === t.signup;
	const hideSettings = [t.signup, t.deleted, t.reset].includes(subject);
	const tone = [t.deleted, t.removed, t.admin].includes(subject) ? 'danger'
		: [t.unusual, t.warning, t.invite].includes(subject) ? 'warning'
		: [t.verified, t.changed].includes(subject) ? 'success' : 'info';
	const content = sanitizeHtml(options.html, {
		allowedAttributes: {
			...sanitizeHtml.defaults.allowedAttributes,
			a: ['href', 'title', 'target', 'class'],
			p: ['class'],
		},
		allowedClasses: { a: ['action', 'fallback'], p: ['hint'] },
	});

	// Inline the base styles for webmail clients that discard the document head.
	return juice(`<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(subject)}</title>
<style>
body { margin:0; padding:0; }
body, .page { background-color:#f4f7fa; }
td { font:16px/1.75 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; color:#243647; }
.wrap { padding:36px 14px; }
.card { max-width:540px; width:100%; table-layout:fixed; background-color:#fff; border:1px solid #e0e9f0; border-radius:22px; }
.sky { border-radius:21px 21px 0 0; background-color:#edf7ff; background-image:linear-gradient(115deg,#dff5ff,#f3f6ff 58%,#ffeef6); text-align:center; padding:22px 0; }
.sky td { vertical-align:middle; }
.stars { font:24px/1.2 Georgia,serif; color:#339fea; width:80px; text-align:center; }
.pink { color:#e678a5; }
.brand { text-align:center; padding:26px 0 0; }
.content { padding:22px 34px 26px; word-break:break-word; overflow-wrap:anywhere; }
img { display:block; max-height:64px; margin:0 auto; max-width:168px; }
h1 { font-size:23px; line-height:1.4; text-align:center; margin:0 0 14px; }
p { margin:0 0 12px; }
a { color:#0672b5; text-decoration:none; }
.action { display:block; text-align:center; background-color:#0672b5; color:#fff; padding:0 16px; line-height:48px; font-weight:bold; border-radius:24px; margin:20px 0 16px; }
.hint, blockquote { margin:8px 0 16px; background-color:#e8f5fd; border-radius:12px; padding:12px 16px; font-size:14px; }
small, .footer { color:#566b7c; font-size:13px; line-height:1.65; }
.danger .hint { border-left:4px solid #df5467; }
.warning .hint { border-left:4px solid #df932e; }
.success .hint { border-left:4px solid #21a579; }
.fallback { display:block; padding:10px 12px; margin-top:6px; background-color:#f4f7fa; border-radius:10px; font-size:12px; line-height:1.5; word-break:break-all; text-decoration:none; }
.footer { border-top:1px solid #e0e9f0; padding:16px 20px; text-align:center; }
@media only screen and (max-width:520px) {
	.wrap { padding:16px 10px !important; }
	.content { padding:20px !important; }
	h1 { font-size:21px !important; }
	.sky { padding:18px 0 !important; }
	.action { display:block !important; text-align:center !important; }
}
@media (prefers-color-scheme:dark) {
	.sky { background-color:#173d57 !important; background-image:linear-gradient(115deg,#13425e,#203554 58%,#432f4c) !important; }
	.stars { color:#74c8fc !important; }
	.pink { color:#ffabc9 !important; }
	body, .page, .fallback { background-color:#151e26 !important; }
	.card { background-color:#1e2b36 !important; }
	.card, .footer, .fallback { border-color:#344653 !important; }
	td { color:#dae6ee !important; }
	small, .footer { color:#b0c4d3 !important; }
	a { color:#74c8fc !important; }
	.action { color:#fff !important; }
	.hint, blockquote { background-color:#173d57 !important; }
}
</style>
</head>
<body>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" class="wrap">
<table role="presentation" class="card" cellpadding="0" cellspacing="0"><tr><td class="${welcome ? 'sky' : 'brand'}" align="center">
<table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr>
${welcome ? '<td aria-hidden="true" class="stars">✦  · ˚</td>' : ''}
<td><img width="${welcome ? 64 : 48}" src="${escapeHtml(logo)}" alt="${escapeHtml(name)}"></td>
${welcome ? '<td aria-hidden="true" class="stars pink">˚ · ✧</td>' : ''}
</tr></table></td></tr>
<tr><td align="left" class="content ${tone}">
<h1>${escapeHtml(subject)}</h1>
${content}
</td></tr><tr><td class="footer">
<a href="${escapeHtml(url)}">${escapeHtml(host)}</a>${hideSettings ? '' : ` &nbsp; | &nbsp; <a href="${escapeHtml(url)}/settings/email">${escapeHtml(t.settings)}</a>`}
<br>${escapeHtml(t.footer)}
</td></tr></table>
</td></tr></table>
</body></html>`);
}
