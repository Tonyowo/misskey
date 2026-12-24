/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, assert, beforeEach, describe, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { defineComponent, nextTick } from 'vue';
import '../setup.unit.js';
import MkMenu from '@/components/MkMenu.vue';
import { preferState } from '../setup.unit.js';

vi.mock('@/utility/touch.js', () => ({
	isTouchUsing: true,
	isHorizontalSwipeSwiping: { value: false },
}));

describe('MkMenu on touch devices', () => {
	const originalMenuStyle = preferState.menuStyle;

	beforeEach(() => {
		preferState.menuStyle = 'popup';
		window.document.body.removeAttribute('inert');
	});

	afterEach(() => {
		cleanup();
		preferState.menuStyle = originalMenuStyle;
		window.document.body.removeAttribute('inert');
	});

	test('only a deliberate downward swipe on the drawer heading dismisses it', async () => {
		const view = render(MkMenu, { props: { items: [], menuTitle: 'Options', asDrawer: true } });
		const title = view.getByText('Options');
		for (const [x, y, end] of [[0, 35, 'touchend'], [120, 80, 'touchend'], [0, 80, 'touchcancel'], [0, 80, 'touchend']] as const) {
			assert.isUndefined(view.emitted('close'));
			await fireEvent.touchStart(title, { touches: [{ clientX: 0, clientY: 0 }] });
			await fireEvent.touchMove(title, { touches: [{ clientX: x, clientY: y }] });
			await fireEvent(title, new TouchEvent(end, { bubbles: true }));
			await nextTick();
		}
		assert.deepEqual(view.emitted('close'), [[false]]);
	});

	test('keeps parent menus visible while opening touch child flyouts', async () => {
		const Wrapper = defineComponent({
			components: {
				MkMenu,
			},
			setup() {
				const items = [{
					type: 'parent' as const,
					text: 'Watermark',
					children: [{
						type: 'button' as const,
						text: 'Preset A',
						action: () => {},
					}],
				}];

				return {
					items,
				};
			},
			template: '<MkMenu :items="items" :asDrawer="false" />',
		});

		const view = render(Wrapper, {
			global: {
				directives: {
					hotkey: {
						mounted() {},
						unmounted() {},
					},
				},
				stubs: {
					MkA: true,
					MkAvatar: true,
					MkEllipsis: true,
					MkUserName: true,
				},
			},
		});

		await fireEvent.click(view.getByRole('menuitem', { name: 'Watermark' }));
		await nextTick();

		assert.exists(view.getByRole('menuitem', { name: 'Watermark' }));
		assert.exists(await view.findByText('Preset A'));
	});
});
