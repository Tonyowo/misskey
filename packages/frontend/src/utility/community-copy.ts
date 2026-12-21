/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { lang } from '@@/js/config.js';
import documents from './community-documents.json';

export const documentLanguage = lang === 'zh-CN' || lang === 'zh-TW' || lang === 'ja-JP' ? lang : 'en-US';
export const copy = documents[documentLanguage];

export function localizedRules(source: string[]) {
	const original = documents['zh-CN'].rules;
	return original.length === source.length && original.every((line, i) => line === source[i]) ? copy.rules : source;
}

export function policyUrl(url: string, kind: 'terms' | 'privacy') {
	const path = '/vite/community/v1/' + kind + '-';
	return url === window.location.origin + path + 'zh-CN.html' ? path + documentLanguage + '.html' : url;
}
