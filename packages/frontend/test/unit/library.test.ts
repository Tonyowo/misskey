/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { computed, nextTick, ref } from 'vue';
import type { entities } from 'misskey-js';
import { useLibraryFilters } from '@/pages/library/filters.js';
import { dayLabel, differentDay } from '@/pages/library/dates.js';
import { canPreview, matchesEntry, previewFile } from '@/pages/library/preview.js';
import { i18n } from '@/i18n.js';

vi.mock('@/composables/use-note.js', () => ({ checkNoteWordMute: () => false }));
vi.mock('@/plugin.js', () => ({ getPluginHandlers: () => [] }));
vi.mock('@/utility/sensitive-file.js', () => ({ shouldHideFileByDefault: () => false }));

afterEach(() => { vi.useRealTimers(); });

test('uses the local calendar day across a year boundary', () => {
	vi.useFakeTimers();
	const now = new Date(2026, 0, 1, 0, 1).getTime();
	vi.setSystemTime(now);
	expect(differentDay(now, now - 120000)).toBe(true);
	expect(dayLabel(now)).toBe(i18n.ts.today);
	expect(dayLabel(now - 120000)).not.toBe(i18n.ts.today);
	expect(dayLabel(new Date(now).toISOString())).toBe(dayLabel(now));
});

test('compact cards do not expose hidden text or sensitive images', () => {
	const image = { type: 'image/png', isSensitive: false } as entities.DriveFile;
	const note = { id: 'post', text: 'hello', files: [image] } as entities.Note;
	expect(previewFile(note)).toBe(image);
	for (const flags of [{ cw: '' }, { hasReplyVisibleContent: true }, { isHidden: true }, { deletedAt: '2026-01-01' }]) {
		expect(canPreview({ ...note, ...flags })).toBe(false);
		expect(previewFile({ ...note, ...flags })).toBeUndefined();
	}
	expect(previewFile({ ...note, files: [{ ...image, isSensitive: true }] })).toBeUndefined();
});

test('closing active filters resets query, direction and time in a single refresh', async () => {
	const paginator = {
		order: ref<'newest' | 'oldest'>('oldest'), initialDate: 123, initialDirection: 'newer' as const,
		searchQuery: ref('sky'), reload: vi.fn(async () => {}),
	};
	const open = useLibraryFilters(paginator);
	open.value = true;
	await nextTick();
	open.value = false;
	await nextTick();
	expect(paginator.searchQuery.value).toBe('');
	expect(paginator.initialDirection).toBe('older');
	expect(paginator.order.value).toBe('newest');
	expect(paginator.initialDate).toBeNull();
	expect(paginator.reload).toHaveBeenCalledOnce();
});

test('closing externally controlled filters resets the current list only if a filter is applied', async () => {
	const open = ref(true);
	const active = {
		order: ref<'newest' | 'oldest'>('newest'), initialDate: 123, initialDirection: 'older' as const,
		searchQuery: ref(''), reload: vi.fn(async () => {}),
	};
	const list = computed(() => active);
	useLibraryFilters(list, computed(() => open.value));
	open.value = false;
	await nextTick();
	expect(active.initialDate).toBeNull();
	open.value = true;
	await nextTick();
	open.value = false;
	await nextTick();
	expect(active.reload).toHaveBeenCalledOnce();
});

test('library filtering matches multiple terms without disclosing hidden text', () => {
	const note = { text: 'Blue sky #随手拍', user: { username: 'bob', name: '小夏', host: 'example.org' } } as entities.Note;
	expect(matchesEntry(note, 'ＢＬＵＥ ＠bob@example.org 小夏 ＃随手拍')).toBe(true);
	expect(matchesEntry(note, 'blue sea')).toBe(false);
	expect(matchesEntry({ ...note, cw: 'warning' }, 'sky')).toBe(false);
	expect(matchesEntry({ ...note, isHidden: true }, '小夏')).toBe(false);
});

test('reply filters include the displayed recipient but never the parent text or hidden author', () => {
	const reply = { text: 'parent', user: { username: 'recipient' } } as entities.Note;
	const note = { text: 'answer', user: { username: 'writer' }, reply } as entities.Note;
	expect(matchesEntry(note, 'recipient answer', true)).toBe(true);
	expect(matchesEntry(note, 'recipient', false)).toBe(false);
	expect(matchesEntry(note, 'parent', true)).toBe(false);
	expect(matchesEntry({ ...note, reply: { ...reply, isHidden: true } }, 'recipient', true)).toBe(false);
});
