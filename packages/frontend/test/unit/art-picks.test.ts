/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import type { entities } from 'misskey-js';
import { topicGallery } from '@/pages/gallery/portfolio.js';
import { artKeys, artPicks, recentArt } from '@/utility/art-picks.js';

function work(id: string, userId: string, md5: string, tag = '') {
	return { id, userId, files: [{ id, md5 }], creation: { work: tag } } as entities.GalleryPost;
}

const one = work('a', '1', 'image1');
const two = work('b', '2', 'image2', 'COS');
const three = work('c', '3', 'image3');

test('boosts subscribed work topics without duplicating authors or re-uploaded images', () => {
	expect(artPicks([one, two, three, work('d', '4', 'image2'), work('e', '1', 'image4')], [], ['cos'], [], 'https://wowcool.moe')).toEqual([two, one, three]);
	expect(artPicks([one, work('d', '4', 'image1'), two], [], [], [], 'https://wowcool.moe')).toEqual([one, two]);
});

test('suppresses seen works, shared links and reposted attachments', () => {
	const notes = [{ text: 'https://wowcool.moe/gallery/b https://other.example/gallery/a', renote: { files: three.files } }] as entities.Note[];
	expect(artPicks([one, two, three], artKeys(one), [], notes, 'https://wowcool.moe')).toEqual([]);
	expect(artPicks([one, two, three], [], [], notes, 'https://wowcool.moe')).toEqual([one]);
});

test('expires old impressions and caps stored keys', () => {
	const recent = Array.from({ length: 300 }, (_, i) => ({ key: String(i), at: 1 }));
	expect(recentArt(recent, 86400000)).toHaveLength(256);
	expect(recentArt(recent, 86400001)).toEqual([]);
});

test('medium topics include untagged creations without widening specific work topics', () => {
	expect(topicGallery('摄影')).toEqual({ kind: 'photo' });
	expect(topicGallery('cos')).toEqual({ kind: 'cos' });
	expect(topicGallery('青空')).toEqual({ topic: '青空' });
});
