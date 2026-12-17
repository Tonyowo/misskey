/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { cleanup, render, waitFor } from '@testing-library/vue';
import { topicName, topicNames, topicPath, topicQuery } from '@/utility/community-topics.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { misskeyApi } from '@/utility/misskey-api.js';

vi.mock('@/i.js', () => ({ $i: { id: 'user' } }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('topic discovery', () => {
	test('accepts Chinese hashtag pairs, normalizes full-width forms and deduplicates', () => {
		expect(topicNames([' ＃周末读书会＃ ', '#周末读书会', 'Ｍisskey', 'MISSKEY', '100％开心', null])).toEqual(['周末读书会', 'misskey', '100%开心']);
		expect(topicPath('100%开心')).toBe('/tags/100%25%E5%BC%80%E5%BF%83');
	});

	test('rejects a partial tag, a path and excessively long input', () => {
		for (const text of ['#', '##', '#城市 漫步', 'a/b', '#摄影 #读书', '书'.repeat(129)]) expect(topicName(text)).toBeNull();
		expect(topicName('书'.repeat(128))).toBe('书'.repeat(128));
	});

	test('uses OR across subscriptions', () => {
		expect(topicQuery(['读书', '摄影'])).toEqual([['读书'], ['摄影']]);
	});

	test('persists one key per topic and never silently removes a failed subscription', async () => {
		const api = vi.mocked(misskeyApi);
		api.mockResolvedValueOnce({ 'tag:读书': '读书' });
		let state!: ReturnType<typeof useTopicSubscriptions>;
		render(defineComponent({
			setup() {
				state = useTopicSubscriptions();
				return () => h('div');
			},
		}));
		await waitFor(() => expect(state.topics.value).toEqual(['读书']));
		const scope = ['client', 'community', 'topics'];
		expect(api).toHaveBeenCalledWith('i/registry/get-all', { scope }, undefined, expect.any(AbortSignal));
		await state.toggle('摄影');
		expect(api).toHaveBeenLastCalledWith('i/registry/set', { scope, key: 'tag:摄影', value: '摄影' }, undefined, expect.any(AbortSignal));
		expect(state.topics.value).toEqual(['摄影', '读书']);
		api.mockRejectedValueOnce(new Error('offline'));
		await state.toggle('摄影');
		expect(state.failed.value).toBe(true);
		expect(state.topics.value).toContain('摄影');
		api.mockResolvedValueOnce({ 'tag:摄影': '摄影', 'tag:读书': '读书' });
		await state.refresh();
		await state.toggle('摄影');
		expect(api).toHaveBeenLastCalledWith('i/registry/remove', { scope, key: 'tag:摄影' }, undefined, expect.any(AbortSignal));
		expect(state.topics.value).toEqual(['读书']);
	});
});
