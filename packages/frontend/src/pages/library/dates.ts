/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { versatileLang } from '@@/js/intl-const.js';
import { i18n } from '@/i18n.js';

const dateFormat = new Intl.DateTimeFormat(versatileLang);
const relative = new Intl.RelativeTimeFormat(versatileLang, { numeric: 'auto' });
const clock = new Intl.DateTimeFormat(versatileLang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function differentDay(a: number | string, b: number | string) {
	return new Date(a).toDateString() !== new Date(b).toDateString();
}

export function dayLabel(time: number | string) {
	const date = new Date();
	if (!differentDay(time, date.getTime())) return i18n.ts.today;
	date.setDate(date.getDate() - 1);
	return differentDay(time, date.getTime()) ? dateFormat.format(new Date(time)) : relative.format(-1, 'day');
}

export function timeLabel(time: string) {
	return clock.format(new Date(time));
}
