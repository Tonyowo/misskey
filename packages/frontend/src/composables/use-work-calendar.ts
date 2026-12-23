/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { useInterval } from '@@/js/use-interval.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { globalEvents, useGlobalEvent } from '@/events.js';
import { calendarUpdates } from '@/utility/work-calendar.js';
import type { CalendarItem } from '@/utility/work-calendar.js';

export function useWorkCalendar(workId?: string) {
	const result = shallowRef<entities.WorksCalendarResponse>();
	const failed = ref(false);
	const busy = ref(false);
	const items = computed(() => result.value?.items ?? []);
	const unread = computed(() => calendarUpdates(items.value));
	const origin = Symbol();
	useGlobalEvent('workCalendarChanged', source => {
		if (source !== origin && !workId) void load();
	});
	let active = false;
	let request = 0;

	async function load() {
		if (!active || busy.value) return;
		const id = ++request;
		try {
			const data = await misskeyApi('works/calendar', { workId }, undefined, AbortSignal.timeout(15000));
			if (id !== request) return;
			result.value = data;
			failed.value = false;
		} catch {
			if (id === request) failed.value = true;
		}
	}

	async function save(key: string, value: unknown) {
		if (busy.value) return false;
		request++;
		busy.value = true;
		try {
			await misskeyApi('i/registry/set', { scope: ['client', 'community', 'work_calendar'], key, value }, undefined, AbortSignal.timeout(15000));
		} catch {
			failed.value = true;
			return false;
		} finally {
			busy.value = false;
		}
		globalEvents.emit('workCalendarChanged', origin);
		await load();
		return !failed.value;
	}

	function activate() {
		if (active) return;
		active = true;
		void load();
	}

	onMounted(activate);
	onActivated(activate);

	function deactivate() {
		active = false;
		request++;
	}

	onDeactivated(deactivate);
	onBeforeUnmount(deactivate);
	useInterval(() => {
		if (active && !window.document.hidden) void load();
	}, 60000, { immediate: false, afterMounted: true });

	return {
		result, failed, busy, items, unread, load,
		toggle: (item: CalendarItem) => save(item.id, !item.enabled),
		read: (item: CalendarItem) => save('seen:' + item.id, item.receipt),
		async markAllRead() {
			if (!result.value || failed.value) await load();
			if (!result.value || failed.value) return false;
			if (!unread.value.length) return true;
			return save('*', Object.fromEntries(items.value.filter(item => item.receipt && item.enabled).map(item => [item.id, item.receipt])));
		},
	};
}
