/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

'use strict';

document.addEventListener('DOMContentLoaded', () => {
	let lang = navigator.language;
	let messages = {};
	try {
		lang = localStorage.getItem('lang') || lang;
		messages = JSON.parse(localStorage.getItem('bootloaderLocales') || '{}') || {};
	} catch {
		// Storage may be unavailable on an error page.
	}
	const dictionaries = /*__RECOVERY__*/{};
	const code = /^zh-(TW|HK|MO|Hant)/i.test(lang) ? 'zh-TW' : lang.startsWith('zh') ? 'zh-CN' : lang.startsWith('ja') ? 'ja-JP' : lang.startsWith('en') ? 'en-US' : '';
	messages = dictionaries[code] ?? messages;
	document.documentElement.lang = lang;
	for (const el of document.querySelectorAll('[data-i18n]')) {
		const key = el.dataset.i18n;
		if (messages[key]) el.textContent = messages[key];
	}
	document.title = document.querySelector('h1').textContent;
});
