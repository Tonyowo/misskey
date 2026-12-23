/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import type { entities } from 'misskey-js';
import { canReviewReport, changeRate, durationLabel } from '@/utility/abuse-report.js';
import MkAbuseReport from '@/components/MkAbuseReport.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';

vi.mock('@/i.js', () => ({ iAmAdmin: false, $i: { id: 'mod' } }));
vi.mock('@/os.js', () => ({ apiWithDialog: vi.fn(), confirm: vi.fn() }));
vi.mock('@/components/MkDiscipline.vue', () => ({ default: { template: '<div/>', mounted(this: { $emit: (...args: unknown[]) => void }) { this.$emit('status', false, false); } } }));
vi.mock('@/router.js', () => ({ createRouter: () => ({ init: vi.fn() }) }));
vi.mock('@/components/MkFolder.vue', () => ({ default: { template: '<div><slot/><slot name="footer"/></div>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/global/RouterView.vue', () => ({ default: { template: '<div/>' } }));

const labels = i18n.ts._communityModeration;
const resolved = { resolved: true, assigneeId: 'other', resolvedAt: '2026-12-01T00:00:00Z', reviewedAt: null };

function openReport(review = false) {
	const report = {
		id: 'report', targetUser: { host: null }, targetUserId: 'target', reporterId: 'reporter', comment: 'details',
		...(review ? { ...resolved, initialResolvedAs: 'reject', resolvedAs: 'reject' } : { resolved: false }),
	} as entities.AdminAbuseUserReportsResponse[number];
	return render(MkAbuseReport, {
		props: { report },
		global: {
			stubs: { MkAcct: true, MkAvatar: true, MkTime: true, Mfm: true, MkA: true },
			directives: { tooltip: {} },
		},
	});
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('moderation queue', () => {
	test('requires a dated decision from someone else that has not been reviewed', () => {
		expect(canReviewReport(resolved, 'mod')).toBe(true);
		expect(canReviewReport(resolved, 'other')).toBe(false);
		expect(canReviewReport({ ...resolved, reviewedAt: resolved.resolvedAt }, 'mod')).toBe(false);
		expect(canReviewReport({ ...resolved, resolvedAt: null }, 'mod')).toBe(false);
		expect(canReviewReport({ ...resolved, resolved: false }, 'mod')).toBe(false);
	});

	test('distinguishes missing data and zero', () => {
		expect(durationLabel(null)).toBe('—');
		expect(durationLabel(0)).toContain('0');
		expect(durationLabel(7200)).toContain('2');
		expect(changeRate(0, 0)).toBe('—');
		expect(changeRate(0, 2)).toContain('0');
		expect(changeRate(1, 2)).toContain('50');
	});

	test('protects the edited reason and submits an explicit other decision as null', async () => {
		const { getByText, getByRole, emitted } = openReport();
		const submit = getByText(labels.saveResolution);
		expect(submit.hasAttribute('disabled')).toBe(true);
		await fireEvent.click(getByText(labels.spam));
		const field = getByRole('textbox') as HTMLTextAreaElement;
		expect(field.value).toBe(labels.spamText);
		await fireEvent.click(getByText(labels.other));
		expect(field.value).toBe('');
		await fireEvent.update(field, '   ');
		expect(submit.hasAttribute('disabled')).toBe(true);
		await fireEvent.update(field, ' **edited** ');
		vi.mocked(os.confirm).mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
		await fireEvent.click(getByText(labels.evidence));
		expect(field.value).toBe(' **edited** ');
		await fireEvent.click(submit);
		await waitFor(() => expect(emitted().resolved).toEqual([['report']]));
		expect(os.confirm).toHaveBeenLastCalledWith(expect.objectContaining({ plainText: true, text: '**edited**' }));
		expect(os.apiWithDialog).toHaveBeenCalledWith('admin/resolve-abuse-user-report', {
			reportId: 'report', resolvedAs: null, reason: '**edited**',
		}, undefined, expect.anything());
	});

	test('canceling a review preserves the form and retry uses the review endpoint', async () => {
		const { getByText, getByRole } = openReport(true);
		await fireEvent.click(getByText(labels.spam));
		vi.mocked(os.confirm).mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
		await fireEvent.click(getByText(labels.saveReview));
		expect(os.apiWithDialog).not.toHaveBeenCalled();
		expect((getByRole('textbox') as HTMLTextAreaElement).value).toBe(labels.spamText);
		await fireEvent.click(getByText(labels.saveReview));
		await waitFor(() => expect(os.apiWithDialog).toHaveBeenCalledWith('admin/review-abuse-user-report', {
			reportId: 'report', resolvedAs: 'accept', reason: labels.spamText,
		}, undefined, expect.anything()));
	});
	test('keeps the public notice separate and resets the action after a rejection', async () => {
		const { getByText, getByPlaceholderText, queryByPlaceholderText } = openReport();
		const t = i18n.ts._discipline;
		await fireEvent.click(getByText(labels.spam));
		await fireEvent.click(getByText(t.mute));
		expect(getByText(t.combined).hasAttribute('disabled')).toBe(true);
		await fireEvent.update(getByPlaceholderText(t.hint), 'public notice');
		await fireEvent.click(getByText(labels.reject));
		expect(queryByPlaceholderText(t.hint)).toBeNull();
		await fireEvent.click(getByText(labels.spam));
		expect(getByText(t.only).getAttribute('aria-pressed')).toBe('true');
		await fireEvent.click(getByText(t.mute));
		vi.mocked(os.confirm).mockResolvedValueOnce({ canceled: false });
		await fireEvent.click(getByText(t.combined));
		await waitFor(() => expect(os.apiWithDialog).toHaveBeenCalledWith('admin/discipline', expect.objectContaining({
			action: 'mute', hours: 24, reason: 'public notice', resolutionReason: labels.spamText, userId: 'target', reportId: 'report',
		}), undefined, expect.anything()));
	});
});
