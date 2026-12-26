/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import MkSuperMenu from '@/components/MkSuperMenu.vue';
import { i18n } from '@/i18n.js';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: navigate }) }));
vi.mock('@/components/MkInput.vue', () => ({
	default: {
		props: ['modelValue'], emits: ['update:modelValue', 'keydown'], methods: { focus: vi.fn() },
		template: `<div><input type="search" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" @keydown="$emit('keydown', $event)"/><slot name="suffix"/></div>`,
	},
}));

const groups = (active = '') => [{
	title: 'System', collapsible: true, items: [
		{ to: '/admin/settings', text: 'General', active: active === 'general' },
		{ to: '/admin/email-settings', text: 'Mail', active: active === 'mail' },
	],
}];
const searchIndex = [
	{ id: 'mail', path: '/admin/email-settings', label: 'Mail', keywords: [], texts: [] },
	{ id: 'child', parentId: 'mail', label: 'Mail host', keywords: [], texts: [] },
];
const global = { stubs: {
	MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
	MkResult: { template: '<p>empty</p>' },
} };

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

test('search keeps only visible destinations, including child anchors, and ignores unfinished IME input', async () => {
	const page = render(MkSuperMenu, { global, props: { def: groups(), searchIndex } });
	const input = page.getByRole('searchbox');
	await fireEvent.update(input, '  Mail  ');
	expect(page.getAllByRole('link')).toHaveLength(2);
	await fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
	expect(navigate).not.toHaveBeenCalled();
	await fireEvent.keyDown(input, { key: 'ArrowUp' });
	await fireEvent.keyDown(input, { key: 'Enter' });
	expect(navigate).toHaveBeenCalledWith('/admin/email-settings#child');
	await fireEvent.update(input, 'General');
	await fireEvent.keyDown(input, { key: 'Enter' });
	expect(navigate).toHaveBeenLastCalledWith('/admin/settings');
	await fireEvent.update(input, 'Mail');
	await page.rerender({ def: [], searchIndex: [] });
	expect(page.queryByRole('link')).toBeNull();
	await fireEvent.keyDown(input, { key: 'Enter' });
	expect(navigate).toHaveBeenCalledTimes(2);
});

test('clearing search preserves expanded groups and follows a changed destination within one group', async () => {
	const page = render(MkSuperMenu, { global, props: { def: groups('general'), searchIndex } });
	const input = page.getByRole('searchbox');
	expect(page.getByRole('button', { name: 'System' }).getAttribute('aria-expanded')).toBe('true');
	await fireEvent.click(page.getByRole('button', { name: 'System' }));
	await fireEvent.update(input, 'Mail');
	await page.rerender({ def: groups('mail') });
	await fireEvent.keyDown(input, { key: 'Escape' });
	expect(page.getByRole('link', { name: 'Mail' }).getAttribute('aria-current')).toBe('page');
	await fireEvent.update(input, 'missing');
	await fireEvent.click(page.getByRole('button', { name: i18n.ts.clear }));
	expect(page.getByRole('button', { name: 'System' }).getAttribute('aria-expanded')).toBe('true');
});
