/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import light from '@@/themes/l-wowcool.json5';
import dark from '@@/themes/d-wowcool.json5';
import type { Theme } from '@@/js/theme.js';

// Older clients persisted the previous instance defaults as explicit selections.
export function migrateSelectedTheme(key: 'lightTheme' | 'darkTheme', value: Theme | null): Theme | null {
	if (key === 'lightTheme' && value?.id === 'twitterpurewhite') return structuredClone(light);
	if (key === 'darkTheme' && value?.id === 'twitterpuredark') return structuredClone(dark);
	return value;
}
