/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import Logger from '@/logger.js';

const logger = new Logger('redis');

// Each connection owns its limiter. Never log Redis command arguments or server replies.
export function redisErrorHandler(label: string, report = (message: string) => logger.error(message)) {
	let last = -Infinity;
	let previous = '';
	let suppressed = 0;
	return (err: NodeJS.ErrnoException) => {
		const code = err.code && /^[A-Z0-9_]{1,40}$/.test(err.code) ? err.code : err.name;
		const now = performance.now();
		if (code === previous && now - last < 30000) {
			suppressed++;
			return;
		}
		report(`${label} connection error (${code}), suppressed=${suppressed}`);
		last = now;
		previous = code;
		suppressed = 0;
	};
}
