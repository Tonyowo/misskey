/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as os from '@/os.js';
import { i18n } from '@/i18n.js';

export async function copyToClipboard(input: string | null) {
	if (!input) return;
	try {
		await navigator.clipboard.writeText(input);
		os.toast(i18n.ts.copiedToClipboard);
	} catch {
		os.toast(i18n.ts._viewFeedback.clipboard);
	}
}
