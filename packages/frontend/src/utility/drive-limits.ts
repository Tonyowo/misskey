/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import bytes from '@/filters/bytes.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';

export function formatDriveUsage(usage: number, capacity: number): string {
	// New servers return zero for unmetered storage. Older servers may still report a quota.
	const used = usage === 0 ? '0B' : bytes(usage, 1);
	return `${i18n.ts._creator.used} ${used}${capacity > 0 ? ' / ' + bytes(capacity, 1) : ''}`;
}

export function maxUploadBytes(policyMb: number): number {
	return Math.min(policyMb * 1024 * 1024, instance.maxFileSize ?? Infinity);
}

export function formatUploadLimit(policyMb: number): string {
	return i18n.tsx._uploader.maxFileSizeIsX({ x: bytes(maxUploadBytes(policyMb), 1) });
}
