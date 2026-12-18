/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { acknowledge, activeToast, dismissToast, toast } from '@/utility/feedback.js';

test('coalesces passive feedback while preserving undo actions and ignoring stale disposal', () => {
	toast('first');
	const first = activeToast.value.id;
	toast('saved');
	const saved = activeToast.value.id;
	toast('saved');
	expect(activeToast.value.id).toBe(saved);
	dismissToast(first);
	expect(activeToast.value.message).toBe('saved');
	const action = { label: 'undo', run: () => {} };
	toast('hidden', action);
	toast('hidden again', action);
	toast('copied');
	toast('updated');
	for (const message of ['hidden', 'hidden again', 'updated']) {
		expect(activeToast.value.message).toBe(message);
		dismissToast(activeToast.value.id);
	}
	expect(activeToast.value).toBeUndefined();
});

test('removing a favorite clears its obsolete collection action', () => {
	toast('saved', { label: 'add', run: () => {} }, 'favorite:1');
	toast('removed', undefined, 'favorite:1');
	expect(activeToast.value.message).toBe('removed');
	dismissToast(activeToast.value.id);
	expect(activeToast.value).toBeUndefined();
});

test('generic confirmations neither replace specific feedback nor queue behind undo', () => {
	acknowledge('ok');
	expect(activeToast.value.message).toBe('ok');
	toast('copied');
	acknowledge('ok');
	expect(activeToast.value.message).toBe('copied');
	toast('removed', { label: 'undo', run: () => {} });
	acknowledge('ok');
	expect(activeToast.value.message).toBe('removed');
	dismissToast(activeToast.value.id);
	expect(activeToast.value).toBeUndefined();
});
