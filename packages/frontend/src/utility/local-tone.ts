/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { del, get, set } from 'idb-keyval';
import { $i } from '@/i.js';
import { genId } from '@/utility/id.js';

function key(marker: string) {
	if (!$i || !marker.startsWith('local-tone:')) throw new Error('Invalid local sound');
	return $i.id + ':' + marker;
}

export async function storeTone(file: File) {
	const marker = 'local-tone:' + genId();
	await set(key(marker), file);
	return marker;
}

export async function readTone(marker: string) {
	const file = await get<File>(key(marker));
	if (!file) throw new Error('Missing local sound');
	return file;
}

export async function removeTone(marker: string) {
	await del(key(marker));
}
