/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDirectLocales } from '../../packages/i18n/built/index.js';

const read = file => readFileSync(file, 'utf8');
const docs = JSON.parse(read('packages/frontend/src/utility/community-documents.json'));
const direct = loadDirectLocales();
const languages = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP'];
const keys = new Set();
const files = ['MkSignupDialog.rules', 'MkSignupDialog.form', 'MkSignin', 'MkSigninDialog', 'MkSignin.input', 'MkSignin.password', 'MkSignin.passkey', 'MkSignin.totp', 'MkForgotPassword.form', 'MkVisitorDashboard', '../pages/signup-complete', '../pages/verify-email', '../pages/reset-password'];
for (const file of files) {
	const source = read('packages/frontend/src/components/' + file + '.vue');
	for (const m of source.matchAll(/i18n\.tsx?\.([\w.]+)/g)) keys.add(m[1].replace(/\.(replace|split|includes|trim)$/, ''));
	for (const m of source.matchAll(/labels\.(\w+)/g)) keys.add('_communityLayout.' + m[1]);
}
for (const lang of languages) {
	for (const key of Object.keys(direct[lang]._accountMail)) keys.add('_accountMail.' + key);
}

function shape(value, reference, path) {
	if (typeof reference === 'string') {
		assert(typeof value === 'string' && value.trim() && !/[<>�]/.test(value), path);
		return;
	}
	assert.deepEqual(Object.keys(value).sort(), Object.keys(reference).sort(), path);
	for (const key of Object.keys(reference)) shape(value[key], reference[key], path + '.' + key);
}

assert.deepEqual(docs['zh-CN'].rules, JSON.parse(read('docs/wowcool/community-rules.zh-CN.json')));
for (const lang of languages) {
	shape(docs[lang], docs['zh-CN'], lang);
	for (const key of keys) {
		const get = code => key.split('.').reduce((node, part) => node?.[part], direct[code]);
		const text = get(lang);
		assert(text && (typeof text !== 'string' || text.trim()), lang + ' missing ' + key);
		if (typeof text !== 'string') continue;
		const params = str => [...str.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
		assert.deepEqual(params(text), params(get('ja-JP')), lang + ' placeholders ' + key);
	}
	for (const kind of ['rules', 'privacy', 'terms']) {
		const html = read('built/_frontend_vite_/community/v1/' + kind + '-' + lang + '.html');
		assert(html.includes('<html lang="' + lang + '">') && html.includes(docs[lang][kind + 'Title']), lang + kind);
		for (const line of docs[lang][kind].flat()) assert(html.includes(line), lang + kind + ' stale build');
	}
}
console.log('Verified four languages, 12 documents and ' + keys.size + ' direct translation keys');
