/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onActivated, onDeactivated, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { useGlobalEvent } from '@/events.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { hideList, matchHiddenNote } from '@/utility/temporary-hide.js';
import { checkNoteWordMute } from '@/composables/use-note.js';

export function useCreatorSuggestions(source: () => readonly string[] | null, strict: boolean | (() => boolean) = false) {
	const items = shallowRef<entities.UsersDiscoveryResponse>([]);
	const busy = ref(false);
	const error = ref(false);
	const rules = hideList()?.rules;
	const people = computed(() => items.value.filter(({ user, note, tag }) => {
		if (!$i || user.id === $i.id || user.isFollowing || user.hasPendingFollowRequestFromYou || user.isBlocking || user.isBlocked || user.isMuted) return false;
		const filters = rules?.value ?? [];
		if (filters.some(rule => (rule.kind === 'author' && rule.value === user.id) || (rule.kind === 'topic' && rule.value === tag))) return false;
		return !note || (!matchHiddenNote(note, $i.id, filters) &&
			!checkNoteWordMute(note, $i, $i.mutedWords) && !checkNoteWordMute(note, $i, $i.hardMutedWords));
	}));

	let active = true;
	let request: AbortController | undefined;
	const interests = computed(() => source()?.slice(0, 20) ?? null);

	async function fetchPeople(background: boolean) {
		request?.abort();
		request = undefined;
		if (!background) items.value = [];
		error.value = false;
		busy.value = false;
		const onlyInterests = typeof strict === 'function' ? strict() : strict;
		if (!$i || !active || !interests.value || (onlyInterests && !interests.value.length)) return;
		const controller = new AbortController();
		request = controller;
		const timer = window.setTimeout(() => controller.abort(), 15000);
		busy.value = !background || !items.value.length;
		try {
			const result = await misskeyApi('users/discovery', { interests: interests.value, onlyInterests, limit: 16 }, undefined, controller.signal);
			if (request === controller) items.value = result;
		} catch {
			if (request === controller) {
				items.value = [];
				error.value = true;
			}
		} finally {
			window.clearTimeout(timer);
			if (request === controller) {
				busy.value = false;
				request = undefined;
			}
		}
	}

	function recommend() {
		return fetchPeople(false);
	}

	function drop(noteId: string) {
		if (items.value.some(item => item.note?.id === noteId)) items.value = items.value.filter(item => item.note?.id !== noteId);
	}

	function resume() {
		if (active && !window.document.hidden) void fetchPeople(true);
	}

	function stop() {
		active = false;
		request?.abort();
		request = undefined;
		items.value = [];
	}

	watch(interests, recommend, { immediate: true });
	onDeactivated(stop);
	onActivated(() => {
		if (active) return;
		active = true;
		resume();
	});
	useGlobalEvent('noteDeleted', drop);
	useGlobalEvent('noteUpdated', note => drop(note.id));

	function excludeUser(id: string) {
		if (request) void recommend();
		else items.value = items.value.filter(item => item.user.id !== id);
	}

	useGlobalEvent('authorExcluded', excludeUser);
	useGlobalEvent('followConfirmed', excludeUser);
	const timer = window.setInterval(() => {
		if (!request && items.value.length) resume();
	}, 120000);
	window.document.addEventListener('visibilitychange', resume);
	onUnmounted(() => {
		stop();
		window.clearInterval(timer);
		window.document.removeEventListener('visibilitychange', resume);
	});
	return { people, busy, error, recommend };
}
