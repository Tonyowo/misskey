/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MiWorkRating } from '@/models/WorkRating.js';
import { releaseDay } from './work-source.js';

type RecordFields = Pick<MiWorkRating, 'startedOn' | 'finishedOn' | 'memo'>;

export function journalToday() {
	return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

// Dates record first start and most recent completion. Never invent dates for
// legacy records on a rating edit, or erase them when shelving a title.
export function journalFields(old: MiWorkRating | undefined, status: MiWorkRating['status'], edit: Partial<RecordFields> = {}): RecordFields {
	const today = journalToday();
	const finishedOn = edit.finishedOn ?? (status === 'done' && old?.status !== 'done' ? today : old?.finishedOn ?? '');
	const startedOn = edit.startedOn ?? (status === 'doing' && old?.status !== 'doing' && !old?.startedOn && !finishedOn ? today : old?.startedOn ?? '');
	return { startedOn, finishedOn, memo: edit.memo?.trim() ?? old?.memo ?? '' };
}

export function validJournal({ startedOn, finishedOn }: RecordFields) {
	const today = journalToday();
	return [startedOn, finishedOn].every(day => !day || (releaseDay(day) && day <= today)) &&
		(!startedOn || !finishedOn || startedOn <= finishedOn);
}
