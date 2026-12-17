/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { useNoteReaction } from '@/composables/use-note-reaction.js';
import { i18n } from '@/i18n.js';

const mocks = vi.hoisted(() => ({
	api: vi.fn(), confirm: vi.fn(), alert: vi.fn(), emit: vi.fn(), changed: vi.fn(), sound: vi.fn(),
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { confirmOnReact: false } } }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: mocks.changed } }));
vi.mock('@/composables/use-note-capture.js', () => ({ noteEvents: { emit: mocks.emit } }));
vi.mock('@/os.js', () => ({ confirm: mocks.confirm, alert: mocks.alert }));
vi.mock('@/utility/sound.js', () => ({ playMisskeySfx: mocks.sound }));

afterEach(() => vi.resetAllMocks());

test('a chip and a card share a single confirmed replacement without deleting first', async () => {
	const card = useNoteReaction('a', () => '❤');
	const chip = useNoteReaction('a', () => '❤');
	mocks.confirm.mockResolvedValue({ canceled: false });
	const action = chip.submit('🎉');
	expect(card.likePending.value).toBe(true);
	expect(await card.submit(null)).toBe(false);
	expect(await action).toBe(true);
	expect(card.likePending.value).toBe(false);
	expect(mocks.api.mock.calls).toEqual([['notes/reactions/create', { noteId: 'a', reaction: '🎉', rejectFallback: true }]]);
	expect(mocks.emit.mock.calls.map(call => call[0])).toEqual(['unreacted:a', 'reacted:a']);
	expect(mocks.changed).toHaveBeenCalledWith('myReactionChanged', 'a', '🎉');
});

test('declining, changing during confirmation and invalid emoji never erase the prior reaction', async () => {
	let value = '🎉';
	const card = useNoteReaction('b', () => value);
	mocks.confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValue({ canceled: false });
	await card.submit('❤');
	const stale = card.submit('❤');
	value = '⭐';
	await stale;
	expect(mocks.api).not.toHaveBeenCalled();
	mocks.api.mockRejectedValueOnce({ code: 'REACTION_UNAVAILABLE' });
	await card.submit(':missing:');
	expect(mocks.alert).toHaveBeenCalledWith({ type: 'error', text: i18n.ts._communityContent.reactionUnavailable });
	expect(mocks.emit).not.toHaveBeenCalled();
	expect(mocks.changed).not.toHaveBeenCalled();
});

test('a late HTTP response cannot double-count an echo or replace a newer streamed choice', async () => {
	let value: string | null = null;
	const card = useNoteReaction('c', () => value);
	const echo = card.submit('❤');
	value = '❤';
	expect(await echo).toBe(true);
	expect(mocks.sound).toHaveBeenCalledTimes(1);
	const remove = card.submit(null);
	value = '🎉';
	await remove;
	value = null;
	const late = card.submit('⭐');
	value = '🎉';
	expect(await late).toBe(false);
	expect(mocks.changed).toHaveBeenCalledTimes(1);
	expect(mocks.emit).not.toHaveBeenCalled();
});

test('clicking the same local emoji after confirmation removes it once', async () => {
	const card = useNoteReaction('d', () => ':cat@.:');
	mocks.confirm.mockResolvedValue({ canceled: false });
	await card.submit(':cat:');
	expect(mocks.api.mock.calls).toEqual([['notes/reactions/delete', { noteId: 'd' }]]);
	expect(mocks.changed).toHaveBeenCalledWith('myReactionChanged', 'd', null);
});
