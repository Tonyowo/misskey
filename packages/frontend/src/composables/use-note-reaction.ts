/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, reactive } from 'vue';
import { noteEvents } from '@/composables/use-note-capture.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { globalEvents } from '@/events.js';
import { prefer } from '@/preferences.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import * as sound from '@/utility/sound.js';

// A card, its reaction chips and an open detail page share the same write lock.
const pending = reactive(new Set<string>());

function comparable(value: string) {
	return value.replace('@.', '').replace(/[\ufe0e\ufe0f]/g, '');
}

export function useNoteReaction(noteId: string, current: () => string | null | undefined) {
	const likePending = computed(() => pending.has(noteId));

	async function submit(reaction: string | null, mock?: (reaction: string) => void) {
		if (!$i || pending.has(noteId)) return false;
		const userId = $i.id;
		pending.add(noteId);
		try {
			const previous = current();
			const same = previous && reaction && comparable(previous) === comparable(reaction);
			if (reaction && (previous || prefer.s.confirmOnReact)) {
				const emoji = reaction.replace('@.', '');
				const text = same ? i18n.ts.cancelReactionConfirm : previous
					? (reaction === '❤' ? i18n.ts._community.switchReaction : i18n.tsx._community.switchEmoji({ emoji }))
					: i18n.tsx.reactAreYouSure({ emoji });
				if ((await os.confirm({ type: 'question', text })).canceled) return false;
			}
			if (current() !== previous) return false;
			if (same) reaction = null;
			if (mock) {
				if (previous) mock(previous);
				if (reaction) mock(reaction);
				return false;
			}

			if (reaction) {
				// The server validates the new reaction before replacing the old one.
				await misskeyApi('notes/reactions/create', { noteId, reaction, rejectFallback: true });
				const latest = current();
				if (latest === previous || latest == null) {
					if (previous && latest === previous) noteEvents.emit(`unreacted:${noteId}`, { userId, reaction: previous });
					noteEvents.emit(`reacted:${noteId}`, { userId, reaction });
				} else if (comparable(latest) !== comparable(reaction)) {
					return false;
				}
				globalEvents.emit('myReactionChanged', noteId, reaction);
				sound.playMisskeySfx('reaction');
				return true;
			} else if (previous) {
				await misskeyApi('notes/reactions/delete', { noteId });
				if (current() && current() !== previous) return false;
				globalEvents.emit('myReactionChanged', noteId, null);
				if (current() === previous) noteEvents.emit(`unreacted:${noteId}`, { userId, reaction: previous });
			}
			return false;
		} catch (error) {
			const unavailable = error && typeof error === 'object' && 'code' in error && error.code === 'REACTION_UNAVAILABLE';
			await os.alert({ type: 'error', text: unavailable ? i18n.ts._communityContent.reactionUnavailable : error instanceof Error ? error.message : i18n.ts.somethingHappened });
			return false;
		} finally {
			pending.delete(noteId);
		}
	}

	return { likePending, submit };
}
