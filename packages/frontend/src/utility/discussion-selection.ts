/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';
import { discussionPicks } from '@/utility/discussion-picks.js';
import { viewedPosts } from '@/utility/community-history.js';
import { topicNames } from '@/utility/community-topics.js';
import { hideList, matchHiddenNote } from '@/utility/temporary-hide.js';
import { checkNoteWordMute } from '@/composables/use-note.js';

export function discussionPreferences() {
	try {
		const saved = miLocalStorage.getItemAsJson(`topicPicks:${$i?.id ?? 'guest'}`);
		return { personalize: !!$i && saved?.personal !== false, hidden: Array.isArray(saved?.hidden) ? topicNames(saved.hidden) : [] };
	} catch {
		return { personalize: false, hidden: [] };
	}
}

export function selectDiscussions(candidates: entities.Note[], list: entities.Note[], { personalize, hidden }: ReturnType<typeof discussionPreferences>) {
	const viewed = viewedPosts(personalize ? $i?.id : undefined);
	const rules = hideList()?.rules.value ?? [];
	const eligible = candidates.filter(post => post.userId !== $i?.id && !viewed.has(post.id) && !post.isHidden && (!$i ||
		(!matchHiddenNote(post, $i.id, rules) && !checkNoteWordMute(post, $i, $i.mutedWords) && !checkNoteWordMute(post, $i, $i.hardMutedWords))));
	return discussionPicks(eligible, { displayed: list, hidden, limit: 2 });
}
