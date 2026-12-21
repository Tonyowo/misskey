/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Display only coarse hints, never the raw user agent or a device identifier.
export function deviceLabel(agent: unknown): string {
	if (typeof agent !== 'string') return '';
	const browser = /MicroMessenger/i.test(agent) ? 'WeChat'
		: /Edg(?:A|iOS)?\//i.test(agent) ? 'Edge'
		: /Firefox|FxiOS/i.test(agent) ? 'Firefox'
		: /OPR\//i.test(agent) ? 'Opera'
		: /Chrome|CriOS/i.test(agent) ? 'Chrome'
		: /Safari/i.test(agent) ? 'Safari' : '';
	const platform = /iPhone|iPad|Android|Windows|Macintosh/.exec(agent)?.[0] ?? /Linux/.exec(agent)?.[0];
	return [browser, platform === 'Macintosh' ? 'macOS' : platform].filter(Boolean).join(' · ');
}
