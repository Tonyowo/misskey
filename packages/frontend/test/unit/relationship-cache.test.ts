/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue';
import { render } from '@testing-library/vue';
import { invalidateRelationships, useRelationshipRefresh } from '@/pages/user/relationship-cache.js';

const channel = vi.hoisted(() => ({ on: vi.fn(), dispose: vi.fn() }));
vi.mock('@/stream.js', () => ({ useStream: () => ({ useChannel: () => channel }) }));

test('refreshes cached relationships once on changes and preserves other visits', async () => {
	const visible = ref(true);
	const refresh = vi.fn();
	const List = defineComponent({
		setup() {
			useRelationshipRefresh(refresh);
			return () => h('div');
		},
	});
	const view = render(defineComponent({
		setup: () => () => h(KeepAlive, {}, { default: () => visible.value ? h(List) : null }),
	}));
	async function toggle() {
		visible.value = !visible.value;
		await nextTick();
	}
	await toggle();
	await toggle();
	expect(refresh).not.toHaveBeenCalled();
	await toggle();
	invalidateRelationships();
	invalidateRelationships();
	await toggle();
	expect(refresh).toHaveBeenCalledTimes(1);
	await toggle();
	channel.on.mock.calls.find(([event]) => event === 'followed')![1]();
	await toggle();
	expect(refresh).toHaveBeenCalledTimes(2);
	view.unmount();
	expect(channel.dispose).toHaveBeenCalledTimes(1);
});
