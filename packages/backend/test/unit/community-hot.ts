/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { discussionOrder, hotTopics, popularOrder } from '@/misc/community-hot.js';

test('hot periods decay points, drop out-of-window or inactive posts and alternate authors', () => {
	const items = [
		{ id: '1', userId: 'a', points: 5 },
		{ id: '2', userId: 'a', points: 4 },
		{ id: '3', userId: 'b', points: 2 },
		{ id: '20', userId: 'c', points: 6 },
		{ id: '24', userId: 'd', points: 40 },
		{ id: '168', userId: 'e', points: 90 },
		{ id: '0', userId: 'f', points: 0 },
	];
	expect(popularOrder(items, Number, 24)).toEqual(['1', '20', '3', '2']);
	expect(popularOrder(items, Number, 168)).toEqual(['24', '1', '20', '3', '2']);
});

test('spaces out alternating prolific authors while keeping every qualifying post', () => {
	const rows = [...'ababca'].map((userId, i) => ({ userId, id: String(i), points: 10 - i }));
	expect(popularOrder(rows, Number, 24)).toEqual(['0', '1', '4', '2', '3', '5']);
});

test('topic ranking favors breadth, caps repetition and rotates single authors', () => {
	const rows = ['a1', 'a2', 'b1', 'ab'].map((tag, i) => ({ tag, authors: i === 3 ? 2 : 1, posts: i === 0 ? 100 : 3, latest: [2, 3, 1, 0][i] }));
	expect(hotTopics(rows, tag => tag[0]).map(row => row.tag)).toEqual(['ab', 'a2', 'b1', 'a1']);
});

test('first public posts, photo essays and questions get a chance without padding or repeat authors', () => {
	const row = { first: false, media: false, poll: false, interactions: 0, text: '这周你准备去哪里拍照？' };
	const rows = [
		{ ...row, userId: 'a', id: 'photo', media: true, text: '这是我在老街拍的夜景' },
		{ ...row, userId: 'b', id: 'question', interactions: 1 },
		{ ...row, userId: 'b', id: 'duplicate', interactions: 2 },
		{ ...row, userId: 'c', id: 'debut', first: true, text: '初次分享我的水彩练习' },
		{ ...row, userId: 'd', id: 'busy', interactions: 4 },
		{ ...row, userId: 'e', id: 'noise', text: '哈哈哈哈哈哈哈哈哈哈？' },
		{ ...row, userId: 'f', id: 'old' },
	];
	expect(discussionOrder(rows, id => id === 'old' ? 168 : 1)).toEqual(['debut', 'question', 'photo']);
});

test('makes room for unanswered short observations without promoting padding, links or mass mentions', () => {
	const rows = ['傍晚河边的樱花开了', '今晚去看什么电影？', '123456789', '哈哈哈哈哈哈哈哈', '傍晚河边的樱花开了 https://example.com', '@a @b 傍晚河边的樱花开了'].map((text, i) => ({
		id: String(i), userId: String(i), first: false, media: false, poll: false, interactions: Number(i === 1), text,
	}));
	expect(discussionOrder(rows, id => id === '1' ? 160 : 32)).toEqual(['0', '1']);
	expect(discussionOrder([{ ...rows[0], id: 'a', affinity: 0.5 }, { ...rows[0], id: 'b' }], () => 5)).toEqual(['a']);
});
