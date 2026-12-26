/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { defineComponent, h, nextTick, ref, toHandlers } from 'vue';
import { preferState } from '../setup.unit.js';
import MkMenu from '@/components/MkMenu.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { hotkeyDirective } from '@/directives/hotkey.js';
import { i18n } from '@/i18n.js';
import { popups, popupMenu } from '@/os.js';

const global = {
	directives: { hotkey: hotkeyDirective },
	stubs: { MkA: true, MkAvatar: true, MkEllipsis: true, MkUserName: true, transition: false },
};
const opener = window.document.createElement('button');
const originalMenuStyle = preferState.menuStyle;
const originalAnimation = preferState.animation;

function renderPopups() {
	return render(defineComponent({
		setup: () => () => h('div', popups.value.map(p => h(p.component, { key: p.id, ...p.props, ...toHandlers(p.events) }))),
	}), { global });
}

beforeEach(() => {
	preferState.menuStyle = 'popup';
	window.document.body.append(opener);
	opener.focus();
});

afterEach(() => {
	cleanup();
	opener.remove();
	popups.value = [];
	preferState.menuStyle = originalMenuStyle;
	preferState.animation = originalAnimation;
	vi.restoreAllMocks();
});

describe('popup menu focus and dismissal', () => {
	test.each(['Enter', 'ArrowRight', ' '])('opens a submenu with %s and returns focus one level at a time', async key => {
		const action = vi.fn();
		const view = render(MkMenu, {
			props: { items: [{ type: 'parent', text: 'Share', children: [{ text: 'Copy', action }] }] },
			global,
		});
		await nextTick();
		const share = view.getByRole('menuitem', { name: 'Share' });
		share.focus();
		await fireEvent.keyDown(share, { key });
		const copy = await view.findByRole('menuitem', { name: 'Copy' });
		await waitFor(() => expect(window.document.activeElement).toBe(copy));
		expect(share.getAttribute('aria-expanded')).toBe('true');
		await fireEvent.keyDown(copy, { key: 'Escape' });
		await nextTick();
		expect(window.document.activeElement).toBe(share);
		expect(view.queryByText('Copy')).toBeNull();
		expect(share.getAttribute('aria-expanded')).toBe('false');
		expect(view.emitted('close')).toBeUndefined();
		await fireEvent.keyDown(share, { key: 'Escape' });
		expect(view.emitted('close')).toEqual([[false]]);
		expect(action).not.toHaveBeenCalled();
	});

	test('leaves mouse hover focus in place, supports keyboard selection and returns with Left', async () => {
		const view = render(MkMenu, {
			props: { items: [{ type: 'radio', text: 'Sort', ref: ref('date'), options: [{ label: 'Date', value: 'date' }] }] },
			global,
		});
		await nextTick();
		const sort = view.getByRole('menuitem', { name: 'Sort' });
		sort.focus();
		await fireEvent.mouseEnter(sort);
		await view.findByRole('menuitemradio');
		expect(window.document.activeElement).toBe(sort);
		await fireEvent.keyDown(sort, { key: 'ArrowRight' });
		const choice = await view.findByRole('menuitemradio');
		await waitFor(() => expect(window.document.activeElement).toBe(choice));
		await fireEvent.keyDown(choice, { key: 'ArrowLeft' });
		expect(window.document.activeElement).toBe(sort);
		expect(view.queryByRole('menuitemradio')).toBeNull();
	});

	test('a dismissed mobile submenu releases both popups and resolves the parent once', async () => {
		preferState.menuStyle = 'drawer';
		const view = renderPopups();
		const onClosing = vi.fn();
		const onClosed = vi.fn();
		const done = popupMenu([{ type: 'parent', text: 'Share', children: [{ text: 'Copy', action: vi.fn() }] }], opener, { onClosing, onClosed });
		await fireEvent.click(await view.findByRole('menuitem', { name: 'Share' }));
		await view.findByRole('menuitem', { name: 'Copy' });
		await fireEvent.click(view.getByRole('button', { name: i18n.ts.close }));
		await waitFor(() => expect(popups.value.length).toBe(0));
		await done;
		expect(onClosing).toHaveBeenCalledTimes(1);
		expect(onClosed).toHaveBeenCalledTimes(1);
		expect(window.document.activeElement).toBe(opener);
	});

	test('Escape first dismisses a hovered flyout, then returns to the original button', async () => {
		const view = renderPopups();
		const done = popupMenu([{ type: 'parent', text: 'Share', children: [{ text: 'Copy', action: vi.fn() }] }], opener);
		const share = await view.findByRole('menuitem', { name: 'Share' });
		await fireEvent.mouseEnter(share);
		await view.findByRole('menuitem', { name: 'Copy' });
		await fireEvent.keyDown(window.document.activeElement!, { key: 'Escape' });
		expect(view.queryByText('Copy')).toBeNull();
		expect(window.document.activeElement).toBe(share);
		await fireEvent.keyDown(share, { key: 'Escape' });
		await done;
		expect(window.document.activeElement).toBe(opener);
	});

	test('a menu dismissed via the backdrop does not steal focus during the exit animation', async () => {
		preferState.animation = true;
		const view = renderPopups();
		const done = popupMenu([{ text: 'Share', action: vi.fn() }], opener);
		const share = await view.findByRole('menuitem', { name: 'Share' });
		share.focus();
		// WebKit's default mousedown action would blur the freshly restored opener.
		const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
		await fireEvent(view.getByTestId('bg'), press);
		expect(press.defaultPrevented).toBe(true);
		await nextTick();
		await nextTick();
		expect(window.document.activeElement).toBe(opener);
		await done;
		expect(window.document.activeElement).toBe(opener);
	});
});

test.each([false, true])('dialog loops both ways, ignores IME Escape and restores the opener (auth %s)', async auth => {
	vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
	const view = render(defineComponent({
		components: { MkModalWindow },
		setup: () => ({ auth }),
		template: '<MkModalWindow ref="modal" :auth="auth" @esc="$refs.modal.close()"><template #header>Options</template><input /><button disabled>Off</button><button>Done</button></MkModalWindow>',
	}), { global });
	await nextTick();
	for (const el of view.container.querySelectorAll<HTMLElement>('button, input')) el.style.visibility = 'visible';
	const first = view.getByTestId('modal-window-close');
	const last = view.getByText('Done');
	const field = view.getByRole('textbox');
	first.focus();
	await fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
	expect(window.document.activeElement).toBe(last);
	await fireEvent.keyDown(last, { key: 'Tab' });
	expect(window.document.activeElement).toBe(first);
	field.focus();
	await fireEvent.keyDown(field, { key: 'Escape', isComposing: true });
	expect(window.document.activeElement).toBe(field);
	await fireEvent.keyDown(field, { key: 'Escape' });
	await waitFor(() => expect(window.document.activeElement).toBe(opener));
});
