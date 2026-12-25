/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SearchIndexItem } from '@/utility/inapp-search.js';
import { filterSearchIndexes } from '@/utility/inapp-search.js';

export function visibleSettings(items: SearchIndexItem[], developer: boolean, compact: boolean, emailEnabled = true): SearchIndexItem[] {
	return filterSearchIndexes(items, item =>
		(emailEnabled || item.path !== '/settings/email') &&
		(developer || !item.keywords.includes('technical-only')) &&
		(!compact || !item.keywords.includes('classic-sidebar')));
}
