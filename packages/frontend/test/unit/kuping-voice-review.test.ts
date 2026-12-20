/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import type { entities } from 'misskey-js';
import VoiceReview from '@/pages/admin/work-voice-review.vue';
import { i18n } from '@/i18n.js';

const request = vi.hoisted(() => vi.fn());
const confirm = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: request }));
vi.mock('@/os.js', () => ({ confirm, success: vi.fn(), alert: vi.fn() }));

const kp = i18n.ts._kuping;
const row = { state: 'linked', work: { id: 'work', sourceUrl: 'https://bgm.tv/subject/400602' } } as entities.AdminWorkLinksResponse[number];
const url = 'https://zh.wikipedia.org/wiki/測試';

function editor(initialPair?: string) {
	request.mockResolvedValueOnce([{
		...row, revision: 'v1', reviewedActors: ['400602:3:7'],
		voiceCast: [{ id: 3, name: 'Star', actors: [
			{ id: 7, name: 'Lin', voiceVerifications: [{ edition: 'ja-JP', source: 'wikipedia-characters', evidence: 'source-needed', sourceUrl: url, checkedOn: '2026-12-19' }] },
			{ id: 8, name: 'Kai' },
			{ id: 9, name: 'Mika', voiceVerifications: [{
				edition: 'ja-JP', source: 'frieren-anime.jp', evidence: 'official-cast',
				sourceUrl: 'https://frieren-anime.jp/staffcast/', checkedOn: '2026-12-19',
			}] },
		] }],
	}]).mockResolvedValue(undefined);
	return render(VoiceReview, { props: { row, initialPair }, global: { stubs: {
		MkLoading: true, MkInfo: true,
		MkButton: { template: '<button><slot/></button>' },
		MkInput: { props: ['modelValue'], template: `<input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)"/>` },
	} } });
}

afterEach(() => {
	cleanup();
	request.mockReset();
	confirm.mockReset();
});

test('voice review checks the source and binds changes to the selected actor and revision', async () => {
	const view = editor();
	const [pair, edition, evidence] = await view.findAllByRole('combobox');
	expect(request).toHaveBeenCalledWith('admin/work-links', { state: 'linked', voiceWorkId: 'work' });
	await fireEvent.update(evidence, 'platform-cast-list');
	expect(view.getByRole('alert').textContent).toBe(kp.voiceBadLink);
	expect(pair.hasAttribute('disabled')).toBe(true);
	await fireEvent.update(edition, 'zh-CN');
	await fireEvent.update(view.getByRole('textbox'), 'https://www.bilibili.com/bangumi/media/md123');
	expect(view.queryByRole('alert')).toBeNull();
	await fireEvent.click(view.getByText(i18n.ts.save));
	expect(request).toHaveBeenLastCalledWith('admin/update-work', {
		workId: 'work', revision: 'v1',
		voice: { roleId: 3, actorId: 7, reset: false, items: [{ edition: 'zh-CN', evidence: 'platform-cast-list', sourceUrl: 'https://www.bilibili.com/bangumi/media/md123' }] },
	});
	expect(view.emitted('saved')).toHaveLength(1);
});

test('cancelled reset does not write, and suppression does not restore built-in records', async () => {
	const view = editor();
	confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
	await fireEvent.click(await view.findByText(kp.voiceReset));
	expect(request).toHaveBeenCalledTimes(1);
	await fireEvent.click(view.getByText(i18n.ts.remove));
	await fireEvent.click(view.getByText(kp.voiceRaw));
	expect(request).toHaveBeenLastCalledWith('admin/update-work', {
		workId: 'work', revision: 'v1', voice: { roleId: 3, actorId: 7, reset: false, items: [] },
	});
});

test('a queue entry selects its exact actor and can keep raw labels without an existing edition', async () => {
	const view = editor('400602:3:8');
	const selector = await view.findByRole('combobox');
	expect((selector as HTMLSelectElement).value).toBe('400602:3:8');
	expect(selector.hasAttribute('disabled')).toBe(true);
	confirm.mockResolvedValueOnce({ canceled: false });
	await fireEvent.click(view.getByText(kp.voiceRaw));
	expect(request).toHaveBeenLastCalledWith('admin/update-work', {
		workId: 'work', revision: 'v1', voice: { roleId: 3, actorId: 8, reset: false, items: [] },
	});
});

test('a removed queue entry cannot silently fall back to another actor', async () => {
	const view = editor('400602:3:99');
	expect((await view.findByRole('alert')).textContent).toBe(kp.stale);
	expect(view.queryByRole('combobox')).toBeNull();
});

const record = {
	version: 7, editorId: 'admin', username: 'editor', createdAt: '2026-12-20T12:00:00Z', rollbackOf: null,
	before: { manual: false, items: [] },
	after: { manual: true, items: [{ edition: 'ja-JP', source: 'wikipedia-characters', evidence: 'source-needed', sourceUrl: url, checkedOn: '2026-12-19' }] },
};

test('history is lazy and restores a server-side snapshot only after confirmation', async () => {
	const view = editor();
	const toggle = await view.findByText(kp.voiceHistory);
	expect(request).toHaveBeenCalledTimes(1);
	request.mockResolvedValueOnce([record]);
	await fireEvent.click(toggle);
	expect(await view.findByText('@editor')).toBeTruthy();
	expect(view.getByText(kp.voiceBuiltin)).toBeTruthy();
	expect(request).toHaveBeenLastCalledWith('admin/work-voice-history', { workId: 'work', key: '400602:3:7', beforeVersion: undefined, limit: 6 });
	confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
	await fireEvent.click(view.getByText(kp.voiceUndo));
	expect(request).toHaveBeenCalledTimes(2);
	await fireEvent.click(view.getByText(kp.voiceUndo));
	expect(request).toHaveBeenLastCalledWith('admin/update-work', {
		workId: 'work', revision: 'v1', voice: { roleId: 3, actorId: 7, reset: false, items: [], rollbackOf: 7 },
	});
	expect(view.emitted('saved')).toHaveLength(1);
});

test('history paginates, resets on actor changes and protects drafts', async () => {
	const view = editor();
	request.mockResolvedValueOnce(Array.from({ length: 6 }, (_, i) => ({ ...record, version: 10 - i })))
		.mockResolvedValueOnce([{ ...record, version: 5 }]).mockResolvedValueOnce([]);
	await fireEvent.click(await view.findByText(kp.voiceHistory));
	expect(view.getAllByText('@editor')).toHaveLength(5);
	await fireEvent.click(view.getByText(i18n.ts.more));
	expect(request).toHaveBeenLastCalledWith('admin/work-voice-history', expect.objectContaining({ beforeVersion: 6 }));
	expect(view.getAllByText('@editor')).toHaveLength(6);
	await fireEvent.update(view.getAllByRole('combobox')[0], '400602:3:8');
	expect(view.queryByText('@editor')).toBeNull();
	await fireEvent.click(view.getByText(kp.voiceHistory));
	expect(view.getByText(kp.voiceNoHistory)).toBeTruthy();
	await fireEvent.click(view.getByText(kp.voiceAdd));
	expect(view.getByText(kp.voiceUnsaved)).toBeTruthy();
});

test('reusing a cast list still requires explicit confirmation for this actor', async () => {
	const view = editor();
	const sourceUrl = 'https://frieren-anime.jp/staffcast/';
	await fireEvent.update(await view.findByLabelText(kp.voiceEditionEvidence), 'official-cast');
	expect(view.getByRole('alert').textContent).toBe(kp.voiceBadLink);
	await fireEvent.update(view.getByLabelText(kp.voiceReuse), sourceUrl);
	expect(view.getByText(kp.voiceOpen).getAttribute('href')).toBe(sourceUrl);
	confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
	await fireEvent.click(view.getByText(i18n.ts.save));
	expect(request).toHaveBeenCalledTimes(1);
	await fireEvent.click(view.getByText(i18n.ts.save));
	expect(request).toHaveBeenLastCalledWith('admin/update-work', {
		workId: 'work', revision: 'v1',
		voice: { roleId: 3, actorId: 7, reset: false, castChecked: true, items: [{ edition: 'ja-JP', evidence: 'official-cast', sourceUrl }] },
	});
});
