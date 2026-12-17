/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { url as siteUrl } from '@@/js/config.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

export function shareNote(id: string) {
	return shareUrl(`${siteUrl}/notes/${id}`);
}

export async function shareUrl(url: string) {
	if (navigator.share) {
		try {
			await navigator.share({ url });
			return;
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
		}
	}
	try {
		await navigator.clipboard.writeText(url);
		os.toast(i18n.ts.copiedToClipboard);
	} catch {
		await os.alert({ title: i18n.ts.copyLink, text: url });
	}
}
