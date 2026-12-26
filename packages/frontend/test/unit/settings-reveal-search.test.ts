/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import { defineComponent, h, provide, ref, withDirectives } from 'vue';
import { DI } from '@/di.js';
import { useRevealSearch } from '@/pages/settings/reveal-search.js';

const page = defineComponent({
	setup() {
		const reveal = useRevealSearch();
		return () => [
			h('div', { 'data-in-app-search-marker-id': 'font' }),
			withDirectives(h('details', { 'data-testid': 'data' }, [
				h('summary', 'Data saver'),
				h('div', { 'data-in-app-search-marker-id': 'data' }),
			]), [[reveal]]),
			withDirectives(h('details', { 'data-testid': 'advanced' }, [
				h('summary', 'Advanced'),
				h('div', { 'data-in-app-search-marker-id': 'general' }, [
					h('div', { 'data-in-app-search-marker-id': 'titlebar' }),
				]),
			]), [[reveal]]),
		];
	},
});

afterEach(() => {
	cleanup();
	window.history.replaceState(null, '', '/');
});

test.each(['', 'font', 'missing'])('does not expand unrelated settings for #%s', hash => {
	window.history.replaceState(null, '', '/settings/preferences#' + hash);
	expect(render(page).container.querySelector('details[open]')).toBeNull();
});

test('opens only the section containing the nested search result', () => {
	window.history.replaceState(null, '', '/settings/preferences#titlebar');
	const view = render(page);
	expect(view.getByTestId('advanced').hasAttribute('open')).toBe(true);
	expect(view.getByTestId('data').hasAttribute('open')).toBe(false);
});

test('an in-app window uses its own search target', () => {
	window.history.replaceState(null, '', '/settings/preferences#titlebar');
	const view = render(defineComponent({
		setup() { provide(DI.inAppSearchMarkerId, ref('data')); },
		components: { SettingsPage: page },
		template: '<SettingsPage/>',
	}));
	expect(view.getByTestId('data').hasAttribute('open')).toBe(true);
	expect(view.getByTestId('advanced').hasAttribute('open')).toBe(false);
});
