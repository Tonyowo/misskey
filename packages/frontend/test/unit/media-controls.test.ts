/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { fireEvent, render } from '@testing-library/vue';
import { defineComponent, h, ref } from 'vue';
import MkLightboxControls from '@/components/MkLightbox.item.controls.vue';
import { i18n } from '@/i18n.js';

test('media slider uses numeric zero and unmutes to the previous volume', async () => {
	const volume = ref(0.65);
	const view = render(defineComponent({
		setup: () => () => h(MkLightboxControls, {
			volume: volume.value,
			'onUpdate:volume': (value: number) => { volume.value = value; },
		}),
	}));
	try {
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityViewing.muteMedia }));
		expect(volume.value).toBe(0);
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityViewing.unmuteMedia }));
		expect(volume.value).toBe(0.65);
		await fireEvent.input(view.getByRole('slider', { name: i18n.ts.volume }), { target: { value: '0' } });
		expect(volume.value).toBe(0);
		expect(view.getByRole('button', { name: i18n.ts._communityViewing.unmuteMedia })).toBeTruthy();
	} finally {
		view.unmount();
	}
});
