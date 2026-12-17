/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, ref, shallowRef } from 'vue';

type Toast = { id: number; key?: string; message: string; action?: { label: string; run: () => void } };
let serial = 0;
const queue = shallowRef<Toast[]>([]);
export const activeToast = computed(() => queue.value[0]);
export const visibleModals = ref(0);

// Keep every undo opportunity, but only the latest passive acknowledgement.
export function toast(message: string, action?: Toast['action'], key?: string) {
	const pending = queue.value.filter(item => item.action && (!key || item.key !== key));
	const last = queue.value.at(-1);
	if (!key && !action && last && !last.action && last.message === message) return;
	queue.value = [...pending, { id: ++serial, key, message, action }];
}

export function dismissToast(id: number) {
	if (activeToast.value?.id === id) queue.value = queue.value.slice(1);
}
