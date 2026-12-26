/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import CommunityPulse from '@/pages/admin/community-pulse.vue';
import Stats from '@/pages/admin/overview.stats.vue';
import ActiveUsers from '@/pages/admin/overview.active-users.vue';
import { i18n } from '@/i18n.js';

const { load, api, confirm } = vi.hoisted(() => ({ load: vi.fn(), api: vi.fn(), confirm: vi.fn() }));
const { chart, destroy } = vi.hoisted(() => ({ chart: vi.fn(), destroy: vi.fn() }));
vi.mock('chart.js', () => ({
	Chart: class {
		constructor(canvas: HTMLCanvasElement, options: unknown) {
			chart(canvas, options);
		}

		destroy = destroy;
	},
}));
vi.mock('@/store.js', () => ({ store: { s: { darkMode: false } } }));
vi.mock('@/utility/init-chart.js', () => ({ initChart: vi.fn() }));
vi.mock('@/composables/use-chart-tooltip.js', () => ({ useChartTooltip: () => ({ handler: vi.fn() }) }));
vi.mock('@/i.js', () => ({ iAmModerator: true, iAmAdmin: false }));
vi.mock('@/pages/admin/load-pulse.js', () => ({ loadPulse: load }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ success: vi.fn(), confirm }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/components/MkInput.vue', () => ({ default: { template: '<input/>' } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: {
	props: ['modelValue'],
	template: `<textarea :value="modelValue" @input="$emit('update:modelValue', $event.target.value)"/>`,
} }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));

const labels = i18n.ts._communityPulse;
const global = { stubs: {
	PageWithHeader: { template: '<main><slot/></main>' },
	MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
	MkLoading: true,
	MkResult: { props: ['text'], template: '<p>{{ text }}</p>' },
	MkError: { template: `<button @click="$emit('retry')">retry</button>` },
} };
const previous = { start: '2026-01-05', end: '2026-02-01', version: '1', covered: true, reports: 3, impressions: 1000 };
const current = { ...previous, start: '2026-02-02', end: '2026-03-01' };
const live = { start: '2026-03-02', end: '2026-03-08', memo: 'live', signups: 10 };
const past = { start: '2026-02-23', end: '2026-03-01', memo: 'past', revision: 2 };
const next = { ...live, start: '2026-03-09', end: '2026-03-15', memo: 'next' };

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

test('empty and incomplete responses recover without showing a blank or broken comparison', async () => {
	load.mockResolvedValueOnce([]).mockResolvedValueOnce([previous]).mockResolvedValueOnce([previous, current, live]);
	const page = render(CommunityPulse, { global });
	expect(await page.findByText(i18n.ts.nothing)).toBeTruthy();
	await fireEvent.click(page.getByRole('button', { name: i18n.ts.reload }));
	await fireEvent.click(await page.findByText('retry'));
	expect(await page.findByText(labels.short)).toBeTruthy();
	expect(page.getAllByRole('link', { name: i18n.ts.abuseReports })).toHaveLength(1);
	expect(load).toHaveBeenLastCalledWith(true);
});

test('the warning gives direct access to reports without duplicating the link', async () => {
	load.mockResolvedValueOnce([previous, { ...current, reports: 5 }, live]);
	const page = render(CommunityPulse, { global });
	const warning = await page.findByText(labels.warning);
	const link = page.getByRole('link', { name: i18n.ts.abuseReports });
	expect(link.parentElement).toBe(warning.parentElement);
	expect(link.getAttribute('href')).toBe('/admin/abuses');
});

test('weekly records keep their date and revision through a Monday refresh and protect edits', async () => {
	load.mockResolvedValueOnce([previous, current, live, past]).mockResolvedValue([previous, current, next, live, past]);
	const page = render(CommunityPulse, { global });
	await page.findByText(labels.short);
	await fireEvent.click(page.getByText(labels.weekly));
	await fireEvent.update(page.getByRole('combobox'), '3');
	expect(await page.findByDisplayValue('past')).toBeTruthy();
	await fireEvent.click(page.getByRole('button', { name: i18n.ts.reload }));
	await fireEvent.update(await page.findByDisplayValue('past'), 'edited');
	confirm.mockResolvedValueOnce({ canceled: true });
	await fireEvent.update(page.getByRole('combobox'), '2');
	expect(page.getByDisplayValue('edited')).toBeTruthy();
	await fireEvent.click(page.getByText(i18n.ts.save));
	expect(api).toHaveBeenCalledTimes(1);
	expect(api.mock.calls[0][1]).toMatchObject({ week: past.start, revision: 2, memo: 'edited' });
});

test('the dashboard distinguishes no data from a failed request and keeps its detail link', async () => {
	load.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([previous, current, live]);
	const page = render(Stats, { global });
	expect(await page.findByText(i18n.ts.nothing)).toBeTruthy();
	await fireEvent.click(page.getByRole('button', { name: i18n.ts.reload }));
	await fireEvent.click(await page.findByText('retry'));
	expect(await page.findByText('10')).toBeTruthy();
	expect(page.getByRole('link', { name: labels.title }).getAttribute('href')).toBe('/admin/community-pulse');
});

test('a failed activity snapshot can retry into a labeled chart and releases the canvas on exit', async () => {
	api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ read: [9, 7], write: [2, 0] });
	const page = render(ActiveUsers, { global });
	await fireEvent.click(await page.findByText('retry'));
	const canvas = await page.findByRole('img');
	expect(canvas.getAttribute('aria-label')).toContain(i18n.ts._communityPanel.write + ' 2');
	expect(api).toHaveBeenLastCalledWith('charts/active-users', { limit: 7, span: 'day' });
	expect(chart.mock.calls[0][0]).toBe(canvas);
	expect(chart.mock.calls[0][1].options.plugins.legend.display).toBe(true);
	page.unmount();
	expect(destroy).toHaveBeenCalledTimes(1);
});

test('no activity displays a quiet empty state instead of an empty chart', async () => {
	api.mockResolvedValueOnce({ read: [0, 0], write: [0, 0] });
	const page = render(ActiveUsers, { global });
	expect(await page.findByText(i18n.ts._communityPanel.noActivity)).toBeTruthy();
	expect(chart).not.toHaveBeenCalled();
});

test('dashboard totals use local accounts and notes, recover independently and allow zero notes', async () => {
	load.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([previous, current, live]);
	api.mockResolvedValueOnce({ usersCount: 998, notesCount: 999, originalUsersCount: 11, originalNotesCount: 0 })
		.mockResolvedValueOnce({ originalUsersCount: 0, originalNotesCount: 0 })
		.mockResolvedValueOnce({ originalUsersCount: 12, originalNotesCount: 81 });
	const page = render(Stats, { global });
	expect(await page.findByText('11')).toBeTruthy();
	expect(page.getByText('0')).toBeTruthy();
	expect(page.queryByText('998')).toBeNull();
	expect(page.queryByText('999')).toBeNull();
	await fireEvent.click(page.getByRole('button', { name: i18n.ts.reload }));
	expect(await page.findByText('10')).toBeTruthy();
	await fireEvent.click(await page.findByText(i18n.ts._viewFeedback.failed, { exact: false }));
	expect(await page.findByText('81')).toBeTruthy();
	expect(page.getByText('12')).toBeTruthy();
	expect(load).toHaveBeenCalledTimes(2);
	expect(api).toHaveBeenCalledWith('stats', {});
});
