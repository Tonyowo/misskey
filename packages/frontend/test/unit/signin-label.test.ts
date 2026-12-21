/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { deviceLabel } from '@/utility/signin-label.js';

test('prefers browser and platform names over compatibility and version strings', () => {
	expect(deviceLabel('Windows Chrome/125 Safari/530 Edg/125')).toBe('Edge · Windows');
	expect(deviceLabel('Linux Android Chrome/122 Safari/534')).toBe('Chrome · Android');
	expect(deviceLabel('iPhone FxiOS/120 Safari')).toBe('Firefox · iPhone');
	expect(deviceLabel('Macintosh Safari')).toBe('Safari · macOS');
	expect(deviceLabel(undefined)).toBe('');
	expect(deviceLabel('private-client/123')).toBe('');
});
