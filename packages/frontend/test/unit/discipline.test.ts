/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import Discipline from '@/components/MkDiscipline.vue';
import { i18n } from '@/i18n.js';

const { api, confirm } = vi.hoisted(() => ({ api: vi.fn(), confirm: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ confirm, success: vi.fn() }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<aside><slot/></aside>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

function view(reportId?: string) {
	return render(Discipline, {
		props: { userId: 'target', reportId },
		global: { stubs: { MkLoading: true, MkTime: true, MkResult: true, MkA: true } },
	});
}

test('starts with history, preserves a reason on collapse and requires confirmation before issuing', async () => {
	api.mockResolvedValue([]);
	confirm.mockResolvedValue({ canceled: true });
	const page = view();
	await page.findByText(i18n.ts._discipline.empty);
	expect(page.queryByRole('textbox')).toBeNull();
	await fireEvent.click(page.getByText(i18n.ts.createNew));
	await fireEvent.update(page.getByRole('textbox'), 'reason');
	await fireEvent.click(page.getByText(i18n.ts.close));
	expect(page.queryByRole('textbox')).toBeNull();
	await fireEvent.click(page.getByText(i18n.ts.createNew));
	expect(page.getByDisplayValue('reason')).toBeTruthy();
	await fireEvent.click(page.getByText(i18n.ts._discipline.issue));
	await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
	expect(api).toHaveBeenCalledOnce();
	expect(page.getByDisplayValue('reason')).toBeTruthy();
});

test('active restrictions and report history do not offer a second action', async () => {
	api.mockResolvedValueOnce([{ id: 'r', reason: 'active restriction', kind: 'freeze', active: true, expiresAt: new Date(Date.now() + 60000).toISOString() }]);
	const account = view();
	await account.findByText('active restriction');
	expect(account.queryByText(i18n.ts.createNew)).toBeNull();
	account.unmount();
	api.mockResolvedValueOnce([]);
	const report = view('report');
	await report.findByText(i18n.ts._discipline.empty);
	expect(report.queryByText(i18n.ts.createNew)).toBeNull();
});
