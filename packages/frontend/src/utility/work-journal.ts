/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

export type JournalEntry = entities.WorksLibraryResponse['items'][number];
export const shelfStates = ['want', 'doing', 'done', 'paused', 'dropped'] as const;

export function journalDate() {
	return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

export function journalDraft(item: JournalEntry) {
	return {
		workId: item.work.id, version: item.version, status: item.status,
		startedOn: item.startedOn, finishedOn: item.finishedOn, memo: item.memo, showcase: item.showcase,
	};
}

export function changeJournalStatus(draft: ReturnType<typeof journalDraft>, status: JournalEntry['status'], today: string) {
	if (status === 'doing' && !draft.startedOn && !draft.finishedOn) draft.startedOn = today;
	if (status === 'done' && draft.status !== status) draft.finishedOn = today;
	draft.status = status;
}

export function journalDatesValid(start: string, finish: string, today: string) {
	return start <= today && finish <= today && (!start || !finish || start <= finish);
}
