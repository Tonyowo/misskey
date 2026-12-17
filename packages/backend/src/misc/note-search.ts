/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SelectQueryBuilder } from 'typeorm';
import type { MiNote } from '@/models/Note.js';

export const noteSearchParams = {
	searchMode: { type: 'string', enum: ['latest', 'media', 'poll', 'popular'] },
	untilScore: { type: 'integer', minimum: 0, description: 'For popular results, pass the last searchScore together with untilId.' },
} as const;

export type NoteSearchOptions = {
	searchMode?: typeof noteSearchParams.searchMode.enum[number];
	untilScore?: number;
};

// The ID breaks ties within a score, not across scores.
export function chronologicalUntil(options: NoteSearchOptions, untilId?: string) {
	return options.searchMode === 'popular' && options.untilScore != null ? undefined : untilId;
}

export function applyNoteSearchMode(query: SelectQueryBuilder<MiNote>, options: NoteSearchOptions, untilId?: string) {
	switch (options.searchMode) {
		case 'media':
			// Resolve the current files, including old notes with stale MIME metadata.
			query.andWhere("note.fileIds != '{}' AND EXISTS (SELECT 1 FROM drive_file f WHERE f.id = ANY(note.fileIds) AND (f.type LIKE 'image/%' OR f.type LIKE 'video/%'))");
			break;
		case 'poll':
			query.andWhere('note.hasPoll = TRUE');
			break;
		case 'popular': {
			const score = '(CASE WHEN jsonb_array_length(note."replyVisibleContents") > 0 THEN 0 ELSE CAST(note.repliesCount AS bigint) END + note.renoteCount + COALESCE((SELECT SUM(value::bigint) FROM jsonb_each_text(note.reactions)), 0))';
			query.addSelect(score, 'search_score').orderBy('search_score', 'DESC').addOrderBy('note.id', 'DESC');
			if (untilId && options.untilScore != null) {
				query.andWhere('(' + score + ', note.id) < (:score, :lastId)', { score: options.untilScore, lastId: untilId });
			}
			break;
		}
	}
}

// Match the SQL snapshot, without any pending Redis reactions merged by packMany.
export function searchScore(note: MiNote) {
	return Object.values(note.reactions).reduce((sum, count) => sum + count, (note.replyVisibleContents.length ? 0 : note.repliesCount) + note.renoteCount);
}
