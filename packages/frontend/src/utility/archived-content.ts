/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';

export function isArchived(host: string | null | undefined, federation: string, canFederate = false): boolean {
	return !canFederate && host != null && federation === 'none';
}

export function remoteSource(href?: string | null): string | null {
	if (!href || !URL.canParse(href)) return null;
	const url = new URL(href);
	if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)) return null;
	return url.href;
}

export function missingNoteLabel(note?: { deletedAt?: string | null; isHidden?: boolean } | null) {
	if (note?.deletedAt) return i18n.ts.deletedNote;
	return note?.isHidden ? i18n.ts._communityViewing.sourcePrivate : i18n.ts._communityViewing.sourceUnavailable;
}
