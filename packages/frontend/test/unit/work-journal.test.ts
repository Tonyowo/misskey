/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { i18n } from '@/i18n.js';
import { addPlayHours, journalLabels, changeJournalStatus, journalDatesValid } from '@/utility/work-journal.js';
import type { journalDraft } from '@/utility/work-journal.js';

test('start, pause, completion and resuming preserve earlier dates and notes', () => {
	const draft: ReturnType<typeof journalDraft> = { workId: 'id', version: 'version', status: 'want', memo: '春日', showcase: false, startedOn: '', finishedOn: '' };
	changeJournalStatus(draft, 'doing', '2024-02-29');
	changeJournalStatus(draft, 'paused', '2024-03-01');
	changeJournalStatus(draft, 'doing', '2024-03-02');
	changeJournalStatus(draft, 'done', '2024-03-04');
	changeJournalStatus(draft, 'dropped', '2024-03-07');
	expect(draft).toMatchObject({ startedOn: '2024-02-29', finishedOn: '2024-03-04', memo: '春日' });
});

test('dates are optional and ordered through today', () => {
	expect(journalDatesValid('', '', '2025-01-01')).toBe(true);
	expect(journalDatesValid('2024-12-31', '2025-01-01', '2025-01-01')).toBe(true);
	expect(journalDatesValid('2025-01-01', '2024-12-31', '2025-01-01')).toBe(false);
	expect(journalDatesValid('', '2025-01-02', '2025-01-01')).toBe(false);
});

test('journal actions match the medium, including subgenres and mixed shelves', () => {
	const kp = i18n.ts._kuping;
	for (const category of ['film', 'tv', 'anime']) {
		expect(journalLabels(category, 'screen')).toMatchObject({ want: kp.want, doing: kp.doing, done: kp.done });
	}
	expect(journalLabels('rpg', 'game')).toEqual(journalLabels('game'));
	expect(journalLabels('game')).toMatchObject({ want: kp.playWant, doing: kp.playing, done: kp.played });
	expect(journalLabels('')).toMatchObject({ want: kp.planned, doing: kp.activeShelf, done: kp.completed });
});

test('adding game time starts at zero and respects the log bounds', () => {
	expect(addPlayHours('', 0.5)).toBe(0.5);
	expect(addPlayHours(7.6, 1)).toBe(8.6);
	expect(addPlayHours(99998.5, 2)).toBe(99999);
});
