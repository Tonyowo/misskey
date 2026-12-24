/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { communityPages } from '../../lib/community-documents.js';
import { localizedRules, policyUrl } from '@/utility/community-copy.js';
import documents from '@/utility/community-documents.json';

vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP' }));

test('only the exact reviewed revision of community rules is translated', () => {
	const rules = documents['zh-CN'].rules;
	expect(localizedRules([...rules])).toEqual(documents['ja-JP'].rules);
	for (const custom of [[], rules.slice(1), [...rules, 'new'], [...rules].reverse()]) {
		expect(localizedRules(custom)).toBe(custom);
	}
});

test('only same-origin, versioned community links change language', () => {
	const path = '/vite/community/v1/terms-zh-CN.html';
	expect(policyUrl(window.location.origin + path, 'terms')).toBe('/vite/community/v1/terms-ja-JP.html');
	for (const url of ['https://example.org' + path, window.location.origin + path + '?custom', window.location.origin + path.replace('v1', 'v2')]) {
		expect(policyUrl(url, 'terms')).toBe(url);
	}
});

test('every localized policy page uses the community icon and omits the contact banner', () => {
	const pages = Object.values(communityPages());
	expect(pages).toHaveLength(12);
	for (const page of pages) {
		const doc = new DOMParser().parseFromString(page, 'text/html');
		expect(doc.querySelector('aside, a[href^="mailto:"]')).toBeNull();
		expect(page).not.toContain('@wowcool.moe');
		for (const rel of ['icon', 'apple-touch-icon']) {
			expect(doc.querySelector(`link[rel="${rel}"]`)?.getAttribute('href')).toBe('/vite/wowcool.png');
		}
	}
});
