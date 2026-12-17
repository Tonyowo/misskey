/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';

export const mediaTypes = [
	'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/apng', 'image/heic', 'image/heif',
	'video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/mpeg',
];

// Never publish a partial result as the size of a bucket.
export async function measureObjects(read: (token?: string) => Promise<ListObjectsV2CommandOutput>) {
	let bytes = 0;
	let objects = 0;
	let token: string | undefined;
	const seen = new Set<string>();
	for (let page = 0; page < 100; page++) {
		const result = await read(token);
		if (result.KeyCount != null && result.KeyCount !== (result.Contents?.length ?? 0)) throw new Error('Incomplete object page');
		for (const entry of result.Contents ?? []) {
			if (entry.Size == null || !Number.isSafeInteger(entry.Size) || entry.Size < 0) throw new Error('Missing object size');
			objects++;
			bytes += entry.Size;
			if (!Number.isSafeInteger(bytes)) throw new Error('Object inventory exceeds safe integer range');
		}
		if (result.IsTruncated === false) return { bytes, objects, measured: new Date().toISOString() };
		if (!result.NextContinuationToken || seen.has(result.NextContinuationToken)) break;
		token = result.NextContinuationToken;
		seen.add(token);
	}
	throw new Error('Incomplete object inventory');
}
