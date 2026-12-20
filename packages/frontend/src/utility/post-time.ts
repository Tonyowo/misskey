/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export function createPostTimeFormatter(locale: string) {
	const day = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
	const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
	const shortDate = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
	const fullDate = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' });

	return {
		detail: (time: number) => `${fullDate.format(time)} ${clock.format(time)}`,
		list(time: number, now: number, justNow: string, relative: () => string): string {
			const age = now - time;
			if (age >= -3000 && age < 60000) return justNow;
			if (age < 3600000) return relative();

			// Compare local calendar days, including days with a daylight saving change.
			const today = new Date(now);
			today.setHours(0, 0, 0, 0);
			if (time >= today.getTime()) return `${day.format(0, 'day')} ${clock.format(time)}`;
			const year = today.getFullYear();
			today.setDate(today.getDate() - 1);
			if (time >= today.getTime()) return `${day.format(-1, 'day')} ${clock.format(time)}`;
			if (new Date(time).getFullYear() !== year) return fullDate.format(time);
			return `${shortDate.format(time)} ${clock.format(time)}`;
		},
	};
}
