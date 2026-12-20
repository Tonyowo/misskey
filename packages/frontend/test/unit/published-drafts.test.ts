/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { misskeyApi } from '@/utility/misskey-api.js';
import { cleanPublishedDraft, retryPublishedDrafts } from '@/utility/published-drafts.js';
import { restrictAudience, splitAudience } from '@/utility/post-audience.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

test('private audiences stay restricted on clients without audience support', () => {
	for (const privateAudience of ['friends', 'self'] as const) {
		expect(splitAudience(privateAudience)).toEqual({ visibility: 'specified', privateAudience });
	}
	for (const visibility of ['public', 'home', 'followers', 'specified'] as const) {
		expect(splitAudience(visibility)).toEqual({ visibility, privateAudience: undefined });
	}
});

beforeEach(() => {
	// The common storage mock is Map-backed and has no enumerable keys.
	const storage = Object.create({
		setItem(this: Record<string, string>, key: string, value: string) { this[key] = value; },
		removeItem(this: Record<string, string>, key: string) { delete this[key]; },
	});
	vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

test('a failed delete retries only the published revision, only for its owner, and never sends another post', async () => {
	const api = vi.mocked(misskeyApi);
	api.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce({ code: 'DRAFT_CHANGED' });
	await Promise.all([cleanPublishedDraft('a', 'draft', 7), cleanPublishedDraft('a', 'draft', 7)]);
	await retryPublishedDrafts('b');
	expect(api).toHaveBeenCalledOnce();
	await retryPublishedDrafts('a');
	await retryPublishedDrafts('a');
	expect(api.mock.calls).toEqual(Array(2).fill(['notes/drafts/delete', { draftId: 'draft', ifRevision: 7 }]));
	expect(Object.keys(window.localStorage)).toHaveLength(0);
});

test('a lost cleanup response is safe to retry', async () => {
	const api = vi.mocked(misskeyApi);
	api.mockRejectedValueOnce({ code: 'NO_SUCH_NOTE_DRAFT' });
	await cleanPublishedDraft('a', 'draft', 1);
	await retryPublishedDrafts('a');
	expect(api).toHaveBeenCalledOnce();
	expect(Object.keys(window.localStorage)).toHaveLength(0);
});

test('reply and quote restrictions never widen any of the four audiences', () => {
	const choices = ['public', 'home', 'followers', 'specified'] as const;
	for (const [i, choice] of choices.entries()) {
		for (const [j, reply] of choices.entries()) {
			for (const [k, quote] of choices.entries()) {
				expect(restrictAudience(choice, reply, quote)).toBe(choices[Math.max(i, j, k)]);
			}
		}
	}
});
