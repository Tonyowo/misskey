/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Reallocate the existing pixel budget along the long axis. Sharp still
// autorotates, strips metadata and avoids enlarging the input.
export function imageBounds(width: number, height: number, thumbnail = false): [number, number] {
	const normal: [number, number] = thumbnail ? [498, 422] : [2048, 2048];
	if (!(width > 0 && height >= 2 * width)) return normal;
	const ratio = height / width;
	const maxHeight = thumbnail ? 2048 : 8192;
	const h = Math.min(maxHeight, Math.floor(Math.sqrt(normal[0] * normal[1] * ratio)));
	return [Math.max(1, Math.floor(normal[0] * normal[1] / h)), h];
}
