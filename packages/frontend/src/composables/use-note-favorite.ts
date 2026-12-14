/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, reactive } from 'vue';
import { claimAchievement } from '@/utility/achievements.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { globalEvents } from '@/events.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

// Timeline payloads omit private favorite state. Resolve it only on demand.
const known = reactive(new Map<string, boolean>());
const pending = reactive(new Set<string>());

export function rememberFavorite(id: string, saved: boolean) {
	known.delete(id);
	known.set(id, saved);
	if (known.size > 500) known.delete(known.keys().next().value!);
}

export async function changeFavorite(noteId: string, requested?: boolean) {
	if (pending.has(noteId)) return;
	pending.add(noteId);
	try {
		let save = requested;
		if (save == null) {
			const state = await misskeyApi('notes/state', { noteId });
			rememberFavorite(noteId, state.isFavorited);
			if (state.isFavorited && (await os.confirm({ type: 'question', text: i18n.ts.unfavoriteConfirm })).canceled) return;
			save = !state.isFavorited;
		}
		await misskeyApi(save ? 'notes/favorites/create' : 'notes/favorites/delete', { noteId });
		rememberFavorite(noteId, save);
		globalEvents.emit('favoriteChanged', noteId, save);
		if (save) claimAchievement('noteFavorited1');
		os.toast(save ? i18n.ts._community.savedPrivate : i18n.ts._community.removedPrivate);
	} catch (err) {
		known.delete(noteId);
		os.alert({ type: 'error', text: err instanceof Error ? err.message : i18n.ts.somethingHappened });
	} finally {
		pending.delete(noteId);
	}
}

export function useNoteFavorite(noteId: string, initiallySaved = false) {
	return {
		saved: computed(() => known.get(noteId) ?? (initiallySaved ? true : undefined)),
		saving: computed(() => pending.has(noteId)),
		saveNote: () => changeFavorite(noteId),
	};
}
