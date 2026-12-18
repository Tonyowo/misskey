/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export function communityContact(info: { maintainerEmail?: string | null; inquiryUrl?: string | null; feedbackUrl?: string | null }) {
	const email = info.maintainerEmail?.trim() || '';
	const seen = new Set<string>();

	function destination(raw?: string | null): string | null {
		if (!raw?.trim()) return null;
		try {
			const url = new URL(raw.trim());
			if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) return null;
			if (url.protocol === 'mailto:' && (!url.pathname || (!url.search && decodeURIComponent(url.pathname).toLowerCase() === email.toLowerCase()))) return null;
			if (url.hostname === 'github.com' && /^\/misskey-dev\/misskey(?:\/|$)/i.test(url.pathname)) return null;
			if (seen.has(url.href)) return null;
			seen.add(url.href);
			return url.href;
		} catch {
			return null;
		}
	}

	return { email, inquiry: destination(info.inquiryUrl), feedback: destination(info.feedbackUrl) };
}
