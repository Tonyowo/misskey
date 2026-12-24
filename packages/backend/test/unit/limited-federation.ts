/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, it, vi } from 'vitest';
import { limitedFederation } from '@/misc/limited-federation.js';

it.each([
	['none', '1', true],
	['none', '0', false],
	['none', undefined, false],
	['specified', '1', false],
	['all', '1', false],
] as const)('reports limited federation for %s with flag %s', (federation, flag, expected) => {
	vi.stubEnv('WOWCOOL_LIMITED_FEDERATION', flag);
	try {
		expect(limitedFederation({ federation })).toBe(expected);
	} finally {
		vi.unstubAllEnvs();
	}
});
