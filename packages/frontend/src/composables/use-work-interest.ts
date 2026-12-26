/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowReactive, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Status = entities.WorksRateRequest['status'];
type Counts = Pick<entities.WorksLibraryResponse, 'want' | 'doing' | 'done' | 'rated'>;

// Only remember status for the current signed-in session, never private journal text.
export const workStatuses = shallowReactive(new Map<string, Status>());
export const savingWorks = shallowReactive(new Set<string>());
export const libraryCounts = shallowRef<Counts>();
let pending: Promise<void> | undefined;
let expires = 0;
let revision = 0;

export function rememberWorkStatus(id: string, status: Status) {
	revision++;
	expires = 0;
	if (status === 'none') workStatuses.delete(id);
	else workStatuses.set(id, status);
}

// Share the recent page between cards. Older entries are checked on demand.
export function loadRecentInterests(): Promise<void> {
	if (pending) return pending;
	if (Date.now() < expires) return Promise.resolve();
	const start = revision;
	pending = misskeyApi('works/library', {}, undefined, AbortSignal.timeout(12000)).then(page => {
		if (start !== revision) return;
		const { want, doing, done, rated } = page;
		libraryCounts.value = { want, doing, done, rated };
		if (!page.more) workStatuses.clear();
		for (const item of page.items) {
			if (item.status !== 'none') workStatuses.set(item.work.id, item.status);
			else workStatuses.delete(item.work.id);
		}
		expires = Date.now() + 60000;
	}).catch(() => {
		// A missing preview never authorizes a write.
		expires = Date.now() + 5000;
	}).finally(() => {
		pending = undefined;
	});
	return pending;
}

async function readEntry(workId: string) {
	const page = await misskeyApi('works/library', { workId }, undefined, AbortSignal.timeout(12000));
	const entry = page.items[0];
	if (page.items.length > 1 || (entry && (entry.work.id !== workId || !entry.version))) throw new Error('Unexpected work entry');
	return entry;
}

export async function addToInterests(workId: string) {
	if (savingWorks.has(workId)) return;
	savingWorks.add(workId);
	try {
		const current = await readEntry(workId);
		if (current && current.status !== 'none') {
			rememberWorkStatus(workId, current.status);
			return 'existing';
		}
		try {
			if (current) {
				// Change only the status of an existing score, review or journal.
				await misskeyApi('works/update-library', { items: [{ workId, version: current.version, status: 'want' }] }, undefined, AbortSignal.timeout(15000));
			} else {
				const saved = await misskeyApi('works/rate', { workId, version: null, status: 'want', score: 0, review: '', spoiler: false }, undefined, AbortSignal.timeout(15000));
				if (!saved.version) throw new Error('Missing work version');
			}
		} catch (error) {
			// A response may have been lost, or another device may have won. Never retry the write.
			const actual = await readEntry(workId);
			if (!actual || actual.status === 'none') throw error;
			rememberWorkStatus(workId, actual.status);
			return 'existing';
		}
		rememberWorkStatus(workId, 'want');
		if (libraryCounts.value) libraryCounts.value = { ...libraryCounts.value, want: libraryCounts.value.want + 1 };
		return 'added';
	} finally {
		savingWorks.delete(workId);
	}
}
