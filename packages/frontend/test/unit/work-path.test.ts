/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { workPath } from '@/utility/work-path.js';

test('only local work links with valid routes become cards', () => {
	const origin = 'https://example.test';
	const id = '00000000-1234-5678-9000-000000000000';
	const path = '/works/' + id;
	for (const suffix of ['', '?review=alice', '?review=' + id + '&reply=' + id]) {
		expect(workPath(origin + path + suffix, origin)).toBe(path + suffix);
	}
	for (const link of [origin + '.invalid' + path, origin + '@other.test' + path, origin + path + '/edit', origin + '/works/no', origin + path + '?redirect=x']) {
		expect(workPath(link, origin)).toBe('');
	}
});
