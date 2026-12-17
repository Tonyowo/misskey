/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import { defineComponent, nextTick } from 'vue';
import type { entities } from 'misskey-js';
import { checkWordMute } from '@/utility/check-word-mute.js';
import { parseRules, renderRules } from '@/utility/word-mute-rules.js';
import { createHideList, hideList, matchHiddenNote, useTemporaryHide } from '@/utility/temporary-hide.js';

vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
const day = 86400000;
const note = (fields: Partial<entities.Note>) => ({ id: 'one', userId: 'artist', ...fields }) as entities.Note;

afterEach(() => {
	cleanup();
	window.localStorage.clear();
	vi.useRealTimers();
});

test('ordinary spaces and slash-delimited phrases are literal, advanced rules keep their meaning', () => {
	const original = [['第 12 集', '完結'], '/桜.+結局/gi', ['A', 'B'], ['東京 日和']];
	const { literal, advanced } = renderRules(original);
	expect(literal).toBe('東京 日和');
	const rules = parseRules(' 第 12 集 \n\n/abc/i', advanced + '\n游戏  结局', original);
	expect(rules).toEqual([['第 12 集'], ['/abc/i'], ...original.slice(0, 3), ['游戏', '结局']]);
	if (typeof rules === 'number') throw new Error('Unexpected invalid line');
	expect(checkWordMute(note({ text: '12 月更新第 3 集 abc' }), null, rules)).toBe(false);
	expect(checkWordMute(note({ text: '第 12 集' }), null, rules)).toEqual([['第 12 集']]);
	expect(checkWordMute(note({ cw: '夜桜の結局' }), null, rules)).toEqual(['/桜.+結局/gi']);
	expect(checkWordMute(note({ text: '夜桜の結局' }), null, rules)).toEqual(['/桜.+結局/gi']);
	expect(checkWordMute(note({ cw: '游戏', text: '结局' }), null, rules)).toEqual([['游戏', '结局']]);
	expect(parseRules('', '\n动画 漫画\n/[/i', original)).toBe(3);
	expect(parseRules('', '', original)).toEqual([]);
});

test('rules expire independently, stay local to an account and cannot be undone by an older toast', () => {
	vi.useFakeTimers();
	const list = createHideList('first');
	const old = list.add({ kind: 'topic', value: 'ＷＯＷ' });
	vi.advanceTimersByTime(1);
	const topic = list.add({ kind: 'topic', value: 'wow' });
	list.remove(old);
	const phrase = list.add({ kind: 'phrase', value: ' 第 １２ 集 ' });
	expect(createHideList('second').rules.value).toEqual([]);
	const reopened = createHideList('first');
	expect(reopened.rules.value).toEqual([phrase, topic]);
	vi.advanceTimersByTime(day);
	expect(reopened.rules.value).toEqual([topic]);
	vi.advanceTimersByTime(day * 6);
	expect(list.rules.value).toEqual([]);
	expect(window.localStorage.getItem(list.key)).toBeNull();
});

test('matches tags, titles, quoted posts and authors but not unrelated text, messages or own posts', () => {
	const list = createHideList('reader');
	const match = (item: entities.Note) => matchHiddenNote(item, 'reader', list.rules.value);
	const tag = list.add({ kind: 'topic', value: 'アニメ' });
	expect(match(note({ tags: ['アニメ部'] }))).toBeUndefined();
	expect(match(note({ tags: ['ｱﾆﾒ'] }))).toEqual(tag);
	const post = list.add({ kind: 'post', value: 'quoted' });
	list.add({ kind: 'message', value: 'one' });
	expect(match(note({ renote: note({ id: 'quoted' }) }))).toEqual(post);
	expect(match(note({ renote: note({ renote: note({ id: 'quoted' }) }) }))).toEqual(post);
	list.remove(post);
	expect(match(note({ renote: note({ id: 'quoted' }) }))).toBeUndefined();
	const phrase = list.add({ kind: 'phrase', value: '第 12 集' });
	expect(match(note({ cw: '第 １２ 集' }))).toEqual(phrase);
	expect(match(note({ userId: 'reader', text: '第 12 集' }))).toBeUndefined();
	expect(match(note({ text: '第 2 集 12 月' }))).toBeUndefined();
	const author = list.add({ kind: 'author', value: 'artist' });
	expect(match(note({}))).toEqual(author);
});

test('a one-time reveal survives focus, but stops on cached navigation and never reveals a different message', async () => {
	const list = hideList()!;
	list.add({ kind: 'message', value: 'one' });
	list.add({ kind: 'message', value: 'two' });
	const Row = defineComponent({
		props: { id: { type: String, required: true } },
		setup(props) { return useTemporaryHide(() => props.id); },
		template: '<button @click="reveal">{{ hidden ? "hidden" : "shown" }}</button>',
	});
	const view = render(defineComponent({
		components: { Row },
		props: ['active', 'id'],
		template: '<KeepAlive><Row v-if="active" :id="id"/></KeepAlive>',
	}), { props: { active: true, id: 'one' } });
	view.getByText('hidden').click();
	window.dispatchEvent(new Event('focus'));
	await nextTick();
	expect(view.getByText('shown')).toBeTruthy();
	await view.rerender({ active: false });
	await view.rerender({ active: true });
	view.getByText('hidden').click();
	await view.rerender({ id: 'two' });
	expect(view.getByText('hidden')).toBeTruthy();
	await view.rerender({ id: 'one' });
	expect(view.getByText('hidden')).toBeTruthy();
});
