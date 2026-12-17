/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { readSeries, seriesKey } from '@/pages/gallery/series.js';

test('same-named series are saved independently for each author', () => {
	const series = '旅人：夏 / 秋';
	const a = { userId: 'alice', series };
	const b = { userId: 'bob', series };
	const first = seriesKey(a.userId, series);
	const second = seriesKey(b.userId, series);
	expect(readSeries({ [first]: a, [second]: b, mismatch: a, obsolete: null, invalid: 5 })).toEqual([
		{ key: first, ...a }, { key: second, ...b },
	]);
});
