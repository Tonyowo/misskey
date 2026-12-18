/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { collectCast, readCast } from '@/misc/work-cast.js';

const role = { id: 123, type: 1, name: '空', nsfw: false, images: { medium: 'https://lain.bgm.tv/r/400/pic/crt/l/12/34/123.jpg' } };
const credit = { id: 123, type: 1, actors: [{ id: 99, name: 'A' }, { id: 99, name: 'A' }, { id: 98, locked: true, name: 'B' }] };

test('limits profile requests and rejects unrelated or unsafe data', async () => {
	const result = await collectCast('52', async url => url.endsWith('/characters') ? [credit, { ...credit, id: 124 }] : role, [], 1);
	expect(result?.castIds).toEqual([123]);
	expect(result?.castData[0].actors).toEqual([{ id: 99, name: 'A' }]);
	expect(result?.castData[0].image).toBe(role.images.medium);
	const revised = role.images.medium + '?r=1692974287';
	expect(readCast([credit], new Map([[123, { ...role, images: { medium: revised } }]]))[0].image).toBe(revised);
	expect(readCast([credit], new Map([[123, { ...role, images: { medium: revised + '&token=abc' } }]]))[0].image).toBe('');
	expect(readCast([credit], new Map([[123, { ...role, images: { medium: 'https://example.org/x' } }]]))[0].image).toBe('');
	await expect(collectCast('52', async url => url.endsWith('/characters') ? [credit] : { ...role, id: 9 }, [], 1)).rejects.toThrow();
});

test('revokes withdrawn profiles but leaves existing credits intact during outages', async () => {
	const before = readCast([credit], new Map([[123, role]]));
	expect((await collectCast('52', async url => url.endsWith('/characters') ? [credit] : { ...role, nsfw: true }, before, 1))?.castData).toEqual([]);
	expect((await collectCast('52', async () => [{ ...credit, locked: true }], before, 1))?.castIds).toEqual([]);
	expect(await collectCast('52', async () => [], before, 1)).toBeNull();
});
