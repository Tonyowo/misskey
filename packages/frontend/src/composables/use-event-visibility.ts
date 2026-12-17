/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { hideList, matchHiddenNote } from '@/utility/temporary-hide.js';
import { checkNoteWordMute } from '@/composables/use-note.js';
import { $i } from '@/i.js';

export function useEventVisibility() {
	const rules = hideList()?.rules;
	return (note: entities.Note) => !note.isHidden && (!$i || (
		!matchHiddenNote(note, $i.id, rules?.value ?? []) &&
		!checkNoteWordMute(note, $i, $i.mutedWords) && !checkNoteWordMute(note, $i, $i.hardMutedWords)
	));
}
