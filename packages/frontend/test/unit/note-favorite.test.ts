/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { useNoteFavorite } from '@/composables/use-note-favorite.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), confirm: vi.fn(), emit: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: mocks.emit } }));
vi.mock('@/os.js', () => ({ toast: vi.fn(), confirm: mocks.confirm, alert: mocks.alert }));

afterEach(() => vi.resetAllMocks());

describe('private favorites', () => {
	test('does not query each rendered note and shares pending state and results', async () => {
		const card = useNoteFavorite('first');
		const detail = useNoteFavorite('first');
		expect(mocks.api).not.toHaveBeenCalled();
		mocks.api.mockResolvedValueOnce({ isFavorited: false });
		const task = card.saveNote();
		expect(detail.saving.value).toBe(true);
		await Promise.all([task, detail.saveNote()]);
		expect(mocks.api).toHaveBeenCalledTimes(2);
		expect(mocks.api).toHaveBeenLastCalledWith('notes/favorites/create', { noteId: 'first' });
		expect(mocks.emit).toHaveBeenCalledWith('favoriteChanged', 'first', true);
		expect(detail.saved.value).toBe(true);
		expect(card.saving.value).toBe(false);
	});

	test('checks a pre-existing favorite and requires confirmation before removal', async () => {
		const card = useNoteFavorite('second');
		mocks.api.mockResolvedValue({ isFavorited: true });
		mocks.confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
		await card.saveNote();
		expect(mocks.api).toHaveBeenCalledTimes(1);
		expect(card.saved.value).toBe(true);
		await card.saveNote();
		expect(mocks.api).toHaveBeenLastCalledWith('notes/favorites/delete', { noteId: 'second' });
		expect(card.saved.value).toBe(false);
	});

	test('never marks a failed save as successful', async () => {
		const card = useNoteFavorite('third');
		mocks.api.mockResolvedValueOnce({ isFavorited: false }).mockRejectedValueOnce(new Error('offline'));
		await card.saveNote();
		expect(card.saving.value).toBe(false);
		expect(card.saved.value).toBeUndefined();
		expect(mocks.alert).toHaveBeenCalled();
		expect(mocks.emit).not.toHaveBeenCalled();
	});
});
