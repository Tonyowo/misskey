/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { redisErrorHandler } from '@/logging/redis-errors.js';

test('limits repeated Redis failures per connection without exposing commands', () => {
	const report = vi.fn();
	const handler = redisErrorHandler('queue', report);
	const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
	try {
		const error = Object.assign(new Error('private data'), { code: 'ECONNREFUSED' });
		handler(error);
		handler(error);
		expect(report).toHaveBeenCalledTimes(1);
		clock.mockReturnValue(30100);
		handler(error);
		expect(report).toHaveBeenLastCalledWith('queue connection error (ECONNREFUSED), suppressed=1');
		handler(Object.assign(error, { code: 'EPIPE' }));
		expect(report).toHaveBeenCalledTimes(3);
		expect(JSON.stringify(report.mock.calls)).not.toContain('private data');
	} finally {
		clock.mockRestore();
	}
});
