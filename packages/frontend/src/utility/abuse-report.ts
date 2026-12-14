/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { lang } from '@@/js/config.js';
import { i18n } from '@/i18n.js';

type Report = entities.AdminAbuseUserReportsResponse[number];
export type Decision = Report['resolvedAs'];

export function canReviewReport(report: Pick<Report, 'resolved' | 'resolvedAt' | 'assigneeId' | 'reviewedAt'>, moderatorId: string) {
	return report.resolved && report.resolvedAt != null && report.reviewedAt == null && report.assigneeId !== moderatorId;
}

export function outcomeLabel(decision: Decision) {
	const labels = i18n.ts._communityModeration;
	return decision === 'accept' ? labels.accept : decision === 'reject' ? labels.reject : labels.other;
}

export function durationLabel(seconds: number | null) {
	if (seconds == null) return '—';
	const [unit, scale] = seconds < 60 ? ['second', 1] as const
		: seconds < 3600 ? ['minute', 60] as const
		: seconds < 86400 ? ['hour', 3600] as const : ['day', 86400] as const;
	return new Intl.NumberFormat(lang, { style: 'unit', unit, maximumFractionDigits: 1 }).format(seconds / scale);
}

export function changeRate(changed: number, reviewed: number) {
	return reviewed === 0 ? '—' : new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 }).format(changed / reviewed);
}
