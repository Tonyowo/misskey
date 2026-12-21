/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { $i } from '@/i.js';
import { checkNoteWordMute } from '@/composables/use-note.js';
import { hideList, matchHiddenNote } from '@/utility/temporary-hide.js';
import { shouldHideFileByDefault } from '@/utility/sensitive-file.js';
import { normalizeQuery } from '@/utility/community-history.js';
import { getPluginHandlers } from '@/plugin.js';

// Compact rows and covers cannot reproduce the full note's reveal controls.
export function canPreview(note: entities.Note): boolean {
	if (note.isHidden || note.deletedAt || note.cw != null || note.hasReplyVisibleContent ||
		note.channel?.isSensitive || note.text?.includes('$[replyVisible') ||
		getPluginHandlers('note_view_interruptor').length) return false;
	if (!$i) return true;
	return !matchHiddenNote(note, $i.id, hideList()?.rules.value ?? []) &&
		!checkNoteWordMute(note, $i, $i.hardMutedWords) && !checkNoteWordMute(note, $i, $i.mutedWords);
}

export function previewFile(note?: entities.Note | null) {
	if (!note || !canPreview(note)) return;
	return note.files?.find(file => file.type.startsWith('image/') && !file.isSensitive && !shouldHideFileByDefault(file));
}

export function matchesEntry(note: entities.Note, input: string, comment = false) {
	const query = normalizeQuery(input).toLowerCase();
	if (!query) return true;
	if (!canPreview(note)) return false;
	const authors = [note.user];
	if (comment && note.reply && canPreview(note.reply)) authors.push(note.reply.user);
	const names = authors.flatMap(author => [author.name, '@' + author.username + (author.host ? '@' + author.host : '')]);
	const text = normalizeQuery([note.text, ...names].join(' ')).toLowerCase();
	return query.split(' ').every(word => text.includes(word));
}
