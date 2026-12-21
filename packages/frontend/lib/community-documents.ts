/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import documents from '../src/utility/community-documents.json' with { type: 'json' };

const languages = { 'zh-CN': '简体中文', 'zh-TW': '繁體中文', 'en-US': 'English', 'ja-JP': '日本語' };
const styles = `
:root{color-scheme:light dark;--bg:#f4f7fa;--card:white;--fg:#243647;--accent:#0672b5;--hint:#e8f5fd}
@media(prefers-color-scheme:dark){:root{--bg:#151e26;--card:#1e2b36;--fg:#dae6ee;--accent:#74c8fc;--hint:#173d57}}
body{background:var(--bg);color:var(--fg);font:16px/1.75 system-ui,sans-serif;margin:0;padding:clamp(10px,3vw,40px)}
main{background:var(--card);max-width:700px;margin:auto;padding:clamp(18px,4vw,42px);border-radius:20px}
header,nav{display:flex;align-items:center;justify-content:space-between;gap:8px 14px;flex-wrap:wrap;font-size:14px}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}a[aria-current]{font-weight:bold;color:var(--fg)}
h1{font-size:1.6rem;line-height:1.3}h2{font-size:1.12rem;margin:24px 0 4px}p{margin:0 0 12px}
aside{background:var(--hint);border-radius:12px;padding:12px 16px;margin:20px 0;font-size:14px}
li{padding:4px}li::marker{color:var(--accent)}ol{padding-left:1.4em}
`;

export function communityPages() {
	const pages: Record<string, string> = {};
	const kinds = ['rules', 'terms', 'privacy'] as const;
	for (const code of Object.keys(languages) as (keyof typeof languages)[]) {
		const data = documents[code];
		for (const kind of kinds) {
			const title = data[`${kind}Title`];
			const body = kind === 'rules' ? '<ol>' + data.rules.map(rule => `<li>${rule}</li>`).join('') + '</ol>'
				: data[kind].map(([heading, text]) => `<h2>${heading}</h2><p>${text}</p>`).join('');
			const links = Object.entries(languages).map(([key, name]) => `<a lang="${key}" href="${kind}-${key}.html"${key === code ? ' aria-current="page"' : ''}>${name}</a>`);
			const nav = kinds.map(key => `<a href="${key}-${code}.html"${key === kind ? ' aria-current="page"' : ''}>${data[`${key}Title`]}</a>`);
			pages[`community/v1/${kind}-${code}.html`] = `<!doctype html>
<html lang="${code}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · WowCool</title><style>${styles}</style>
<main><header><a href="/"><img src="/vite/wowcool.png" width="52" alt="WowCool"></a><nav>${links.join('')}</nav></header>
<h1>${title}</h1><nav>${nav.join('')}</nav><aside>${data.revision}<br><a href="mailto:baka@wowcool.moe">baka@wowcool.moe</a></aside>${body}</main></html>`;
		}
	}
	return pages;
}
