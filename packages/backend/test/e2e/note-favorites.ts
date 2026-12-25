/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as assert from 'node:assert/strict';
import { test } from 'vitest';
import { api, castAsError, failedApiCall, post, signup } from '../utils.js';

test('batched favorite status is private, bounded and respects lost visibility', async () => {
	const author = await signup();
	const reader = await signup();
	const first = await post(author, { text: '夏日祭插画' });
	const other = await post(author, { text: '次回预告' });
	const params = { noteIds: [first.id, other.id] };
	const endpoint = 'notes/favorites/statuses';
	assert.equal((await api(endpoint, params)).status, 401);
	assert.equal((await api(endpoint, { noteIds: [] }, reader)).status, 400);
	assert.equal((await api(endpoint, { noteIds: [first.id, first.id] }, reader)).status, 400);
	assert.equal((await api(endpoint, { noteIds: Array.from({ length: 101 }, (_, i) => first.id + i) }, reader)).status, 400);
	const save = () => api('notes/favorites/create', { noteId: first.id }, reader);
	const requests = await Promise.all([save(), save()]);
	assert.deepEqual(requests.map(r => r.status).sort(), [204, 400]);
	assert.equal(castAsError(requests.find(r => r.status === 400)!.body as unknown as Record<string, unknown>).error.code, 'ALREADY_FAVORITED');
	assert.deepEqual((await api(endpoint, params, reader)).body, [first.id]);
	assert.deepEqual((await api(endpoint, params, author)).body, []);
	assert.equal((await api('blocking/create', { userId: reader.id }, author)).status, 200);
	assert.deepEqual((await api(endpoint, params, reader)).body, []);
	assert.equal((await api('notes/state', { noteId: first.id }, reader)).body.isFavorited, false);
	assert.deepEqual((await api('i/favorites', {}, reader)).body, []);
	const remove = () => api('notes/favorites/delete', { noteId: first.id }, reader);
	assert.deepEqual((await Promise.all([remove(), remove()])).map(r => r.status).sort(), [204, 400]);
	const blocked = await save();
	assert.equal(blocked.status, 400);
	assert.equal(castAsError(blocked.body as unknown as Record<string, unknown>).error.code, 'NO_SUCH_NOTE');
});

test('private selection does not add a post to a collection made public on another device', async () => {
	const user = await signup();
	const note = await post(user, { text: '画展' });
	const clip = (await api('clips/create', { name: '画展收藏', isPublic: false }, user)).body;
	const args = { clipId: clip.id, noteId: note.id };
	assert.equal((await api('clips/update', { clipId: clip.id, isPublic: true, name: clip.name }, user)).status, 200);
	await failedApiCall({ endpoint: 'clips/add-note', parameters: { ...args, allowPublic: false }, user }, {
		status: 400, code: 'PUBLIC_CLIP_CONFIRMATION_REQUIRED', id: '40a94463-422f-4b4b-915b-bc59cfecabd5',
	});
	assert.equal((await api('clips/add-note', { ...args, allowPublic: true }, user)).status, 204);
});

test('an unavailable emoji leaves the original reaction intact', async () => {
	const user = await signup();
	const note = await post(user, { text: '画画' });
	const params = { noteId: note.id, rejectFallback: true };
	assert.equal((await api('notes/reactions/create', { ...params, reaction: '🎉' }, user)).status, 204);
	await failedApiCall({ endpoint: 'notes/reactions/create', parameters: { ...params, reaction: ':missing_emoji:' }, user }, {
		status: 400, code: 'REACTION_UNAVAILABLE', id: '6ade7526-dce0-4e07-a09b-dd68afecb537',
	});
	assert.equal((await api('notes/show', { noteId: note.id }, user)).body.myReaction, '🎉');
	assert.equal((await api('notes/reactions/create', { ...params, reaction: 'love' }, user)).status, 204);
	assert.equal((await api('notes/show', { noteId: note.id }, user)).body.myReaction, '❤');
	const other = await signup();
	const privateNote = await post(user, { visibility: 'followers', text: '仅关注者' });
	await failedApiCall({ endpoint: 'notes/reactions/create', parameters: { noteId: privateNote.id, reaction: '❤' }, user: other }, {
		status: 400, code: 'NO_SUCH_NOTE', id: '033d0620-5bfe-4027-965d-980b0c85a3ea',
	});
});

test('folder membership is owner scoped and independent of bookmarks', async () => {
	const user = await signup();
	const other = await signup();
	const note = await post(other, { text: '画展' });
	const params = { noteId: note.id };
	const clip = (await api('clips/create', { name: '画展收藏', isPublic: false }, user)).body;
	await api('clips/create', { name: '旅行', isPublic: false }, user);
	assert.equal((await api('clips/list', params)).status, 401);
	assert.equal((await api('notes/favorites/create', params, user)).status, 204);
	assert.deepEqual((await api('clips/list', params, user)).body, []);
	const args = { ...params, clipId: clip.id };
	assert.equal((await api('clips/add-note', args, user)).status, 204);
	assert.deepEqual((await api('clips/list', params, other)).body, []);
	assert.equal((await api('notes/favorites/delete', params, user)).status, 204);
	assert.deepEqual((await api('clips/list', params, user)).body.map(c => c.id), [clip.id]);
	assert.equal((await api('clips/remove-note', args, user)).status, 204);
	assert.deepEqual((await api('clips/list', params, user)).body, []);
	assert.equal((await api('clips/list', {}, user)).body.length, 2);
});
