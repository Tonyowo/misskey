/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { miLocalStorage } from '@/local-storage.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// One key per revision so tabs cannot overwrite each other's pending work.
// Never persist text, credentials or a request to create a post.
const running = new Map<string, Promise<void>>();

export function cleanPublishedDraft(owner: string, draftId: string, revision: number) {
	if (!Number.isSafeInteger(revision) || revision < 1) return Promise.resolve();
	const key = `publishedDraft:${owner}:${draftId}:${revision}` as const;
	const existing = running.get(key);
	if (existing) return existing;
	try {
		miLocalStorage.setItem(key, '1');
	} catch {
		// Still try immediately when storage is unavailable.
	}
	const task = (async () => {
		try {
			await misskeyApi('notes/drafts/delete', { draftId, ifRevision: revision });
		} catch (err) {
			const code = (err as { code?: string } | null)?.code;
			if (code !== 'NO_SUCH_NOTE_DRAFT' && code !== 'DRAFT_CHANGED') return;
		}
		try {
			miLocalStorage.removeItem(key);
		} catch {
			// A repeated conditional deletion is safe.
		}
	})().finally(() => running.delete(key));
	running.set(key, task);
	return task;
}

export async function retryPublishedDrafts(owner: string) {
	const prefix = 'publishedDraft:' + owner + ':';
	try {
		for (const key of Object.keys(window.localStorage)) {
			if (!key.startsWith(prefix)) continue;
			const match = /^([a-zA-Z0-9]+):(\d+)$/.exec(key.slice(prefix.length));
			if (match) await cleanPublishedDraft(owner, match[1], Number(match[2]));
		}
	} catch {
		// Storage may be blocked in a private browsing context.
	}
}
