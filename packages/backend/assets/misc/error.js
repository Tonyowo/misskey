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
	if (lang.startsWith('zh')) {
		messages = {
			title: '服务暂时不可用',
			serverError: '请稍后再试。如果仍然打不开，可以把错误编号发给管理员。',
			reload: '重新加载',
			otherOption: '查看详情与修复选项',
			otherOption1: '清除偏好设置和缓存',
			otherOption2: '打开简易版',
			otherOption3: '打开修复工具',
		};
	}
	document.documentElement.lang = lang;
	for (const el of document.querySelectorAll('[data-i18n]')) {
		const key = el.dataset.i18n;
		if (messages[key]) el.textContent = messages[key];
	}
	document.title = document.querySelector('h1').textContent;
});
