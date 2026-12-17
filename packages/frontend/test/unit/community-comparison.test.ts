/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { assessment, metric } from '@/utility/community-comparison.js';
import type { Period } from '@/utility/community-comparison.js';

const baseline = { covered: true, version: '1', reports: 3, impressions: 1000, activated: 5, answered: 4, read: 2, minutes: 50 } as Period;

test('compare rates, not raw report counts, and distinguish missing observations from zero', () => {
	expect(assessment(baseline, { ...baseline, reports: 4, impressions: 2000 })).toBe('ready');
	expect(assessment(baseline, { ...baseline, reports: 2, impressions: 500 })).toBe('warning');
	expect(assessment(baseline, { ...baseline, covered: false })).toBe('short');
	expect(assessment(baseline, { ...baseline, version: '2' })).toBe('short');
	expect(assessment(baseline, { ...baseline, read: null })).toBe('short');
	expect(metric(null, 10).value).toBe('—');
	expect(metric(0, 10).value).toBe('0.0%');
	expect(metric(3, 1500, 1000).value).toBe('2.0');
});
