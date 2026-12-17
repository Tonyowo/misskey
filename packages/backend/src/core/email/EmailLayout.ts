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
.card { max-width:540px; width:100%; background-color:#fff; border:1px solid #e0e9f0; border-radius:22px; }
.content { padding:32px 34px 28px; word-break:break-word; overflow-wrap:anywhere; }
img { display:block; max-height:52px; max-width:168px; }
h1 { font-size:23px; line-height:1.4; margin:24px 0 14px; }
p { margin:0 0 12px; }
a { color:#0672b5; text-decoration:none; }
.action { display:inline-block; background-color:#0672b5; color:#fff; padding:0 34px; line-height:48px; font-weight:bold; border-radius:24px; margin:8px 0 20px; }
.hint, blockquote { margin:8px 0 16px; background-color:#e8f5fd; border-radius:12px; padding:12px 16px; font-size:14px; }
small, .footer { color:#566b7c; font-size:13px; line-height:1.65; }
.fallback { display:block; word-break:break-all; text-decoration:underline; }
.footer { border-top:1px solid #e0e9f0; padding:18px 24px; text-align:center; }
@media only screen and (max-width:520px) {
	.wrap { padding:16px 10px !important; }
	.content { padding:24px 20px !important; }
	.action { display:block !important; text-align:center !important; }
}
@media (prefers-color-scheme:dark) {
	body, .page { background-color:#151e26 !important; }
	.card { background-color:#1e2b36 !important; }
	.card, .footer { border-color:#344653 !important; }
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
<table role="presentation" class="card" cellpadding="0" cellspacing="0"><tr><td align="left" class="content">
<img src="${escapeHtml(logo)}" alt="${escapeHtml(name)}">
<h1>${escapeHtml(subject)}</h1>
${content}
</td></tr><tr><td class="footer">
<a href="${escapeHtml(url)}">${escapeHtml(host)}</a> &nbsp; | &nbsp; <a href="${escapeHtml(url)}/settings/email">${escapeHtml(t.settings)}</a>
<br>${escapeHtml(t.footer)}
</td></tr></table>
</td></tr></table>
</body></html>`);
}
