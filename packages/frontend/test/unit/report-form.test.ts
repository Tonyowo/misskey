/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { nextTick } from 'vue';
import { userDetailed } from '../../.storybook/fakes.js';
import type { ReportEvidence } from '@/utility/report-form.js';
import { composeReport, evidenceLinks, reportedNoteId, reportSummary, reportTitle } from '@/utility/report-form.js';
import MkAbuseReportWindow from '@/components/MkAbuseReportWindow.vue';
import { i18n } from '@/i18n.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), emit: vi.fn(), hide: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: mocks.emit } }));
vi.mock('@/utility/hide-actions.js', () => ({ hideTemporarily: mocks.hide }));
vi.mock('@/router.js', () => ({ mainRouter: { push: vi.fn() } }));
vi.mock('@/components/MkModal.vue', () => ({ default: { emits: ['click', 'closed', 'esc'], template: '<div><slot name="header"/><slot/></div>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: {
	props: ['modelValue'], emits: ['update:modelValue'],
	template: '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)"/>',
} }));

const labels = i18n.ts._communitySafety;
const user = userDetailed();

function form(evidence?: ReportEvidence) {
	return render(MkAbuseReportWindow, { props: { user, evidence } });
}

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});

test('keeps local and remote links and summarizes both new and legacy reports without the URL template', () => {
	const links = evidenceLinks({ kind: 'note', id: 'n', remote: 'https://remote.example/n' }, 'https://local.example', '/@artist');
	expect(links).toEqual(['https://local.example/notes/n', 'https://remote.example/n']);
	expect(evidenceLinks({ kind: 'note', id: 'n', remote: 'not a link' }, '', '')).toEqual(['/notes/n']);
	expect(evidenceLinks({ kind: 'content', url: '/gallery/g' }, '', '')).toEqual(['/gallery/g']);
	expect(reportSummary(composeReport('举报帖子', '未标剧透', 'artist', links, ''))).toBe('【举报帖子 · 未标剧透】 @artist');
	expect(reportSummary('Local Note: /notes/n\n-----\n抄袭\n详情')).toBe('抄袭');
	expect(reportSummary('Page: /pages/p\n-----\n')).toBe('');
	expect(reportSummary('旧记录')).toBe('旧记录');
});

test('account reports require a description and count evidence towards the limit', async () => {
	const view = form();
	const button = view.getByText(labels.submit) as HTMLButtonElement;
	await fireEvent.click(view.getByText(labels.harassment));
	expect(button.disabled).toBe(true);
	await fireEvent.update(view.getByRole('textbox'), '   ');
	expect(button.disabled).toBe(true);
	await fireEvent.update(view.getByRole('textbox'), '字'.repeat(2048));
	expect(button.disabled).toBe(true);
	await fireEvent.update(view.getByRole('textbox'), '说明');
	mocks.api.mockResolvedValue(undefined);
	await fireEvent.click(button);
	expect(mocks.api.mock.calls[0][1].comment).toContain('/@' + user.username);
	await fireEvent.click(view.getByText(labels.author));
	expect(mocks.hide).toHaveBeenCalledWith(expect.objectContaining({ kind: 'author', value: user.id }));
});

test('chat reports submit once, attach the message link and only hide on explicit request', async () => {
	const view = form({ kind: 'chat', id: 'message' });
	const button = view.getByText(labels.submit) as HTMLButtonElement;
	await fireEvent.click(view.getByText(labels.other));
	expect(button.disabled).toBe(true);
	await fireEvent.click(view.getByText(labels.spoiler));
	let finish!: () => void;
	mocks.api.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
	button.click();
	button.click();
	expect(mocks.api).toHaveBeenCalledTimes(1);
	expect(mocks.api.mock.calls[0][1]).toEqual({ userId: user.id, comment: expect.stringContaining('/chat/messages/message') });
	finish();
	await view.findByText(labels.sent);
	expect(mocks.emit).toHaveBeenCalledWith('abuseReportSubmitted');
	expect(mocks.hide).not.toHaveBeenCalled();
	await fireEvent.click(view.getByText(labels.message));
	expect(mocks.hide).toHaveBeenCalledWith({ kind: 'message', value: 'message' });
});

test('timeout unlocks the form, preserving input while checking progress in a new tab', async () => {
	vi.useFakeTimers();
	const view = form({ kind: 'note', id: 'p' });
	await fireEvent.update(view.getByRole('textbox'), '补充说明');
	mocks.api.mockImplementationOnce((_, __, ___, signal: AbortSignal) => new Promise((resolve, reject) => {
		signal.addEventListener('abort', () => reject(new Error('timeout')));
	}));
	await fireEvent.click(view.getByText(labels.submit));
	await vi.advanceTimersByTimeAsync(20000);
	await nextTick();
	expect(view.getByRole('link').getAttribute('target')).toBe('_blank');
	expect((view.getByRole('textbox') as HTMLTextAreaElement).value).toBe('补充说明');
	expect(mocks.emit).not.toHaveBeenCalled();
	mocks.api.mockResolvedValue(undefined);
	await fireEvent.click(view.getByText(labels.submit));
	expect(mocks.api).toHaveBeenCalledTimes(2);
	expect(view.getByText(labels.sent)).toBeTruthy();
});

test('report rows use the category without exposing evidence or the private explanation', () => {
	expect(reportTitle(composeReport('举报帖子', '侵权搬运', '画师', ['/notes/1'], '说明'))).toBe('侵权搬运');
	expect(reportTitle(composeReport('举报用户', undefined, '作者', [], '说明'))).toBe('举报用户');
	expect(reportTitle('旧记录')).toBe('旧记录');
});

test('advertising can be selected without losing the note evidence', async () => {
	const view = form({ kind: 'note', id: 'n' });
	const spam = i18n.ts._communityProtection.spam;
	await fireEvent.click(view.getByText(spam));
	mocks.api.mockResolvedValue(undefined);
	await fireEvent.click(view.getByText(labels.submit));
	expect(mocks.api.mock.calls[0][1].comment).toContain(spam);
	expect(mocks.api.mock.calls[0][1].comment).toContain('/notes/n');
});

test('optional hiding waits for a successful report and targets the reported post on retry', async () => {
	const view = form({ kind: 'note', id: 'reported' });
	await fireEvent.click(view.getByText(labels.spoiler));
	const option = view.getByRole('checkbox') as HTMLInputElement;
	expect(option.checked).toBe(false);
	await fireEvent.click(option);
	mocks.api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
	await fireEvent.click(view.getByText(labels.submit));
	await view.findByText(labels.reportFailed);
	expect(mocks.hide).not.toHaveBeenCalled();
	expect(option.checked).toBe(true);
	await fireEvent.click(view.getByText(labels.submit));
	await view.findByText(labels.sent);
	expect(mocks.hide).toHaveBeenCalledExactlyOnceWith({ kind: 'post', value: 'reported' });
});

test('preview uses only a local structured post link', () => {
	const base = 'https://example.org';
	const comment = composeReport('post', 'spam', 'alice', [base + '/notes/abc'], 'details');
	expect(reportedNoteId(comment, base)).toBe('abc');
	expect(reportedNoteId(comment.replace('/abc', '/abc?x'), base)).toBeNull();
	expect(reportedNoteId(comment, 'https://other.example')).toBeNull();
	expect(reportedNoteId('details\n' + base + '/notes/abc', base)).toBeNull();
});
