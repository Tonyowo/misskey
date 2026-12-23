/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

export const bookmarkScope = ['client', 'community', 'gallery_saved'];
export type ArtKind = NonNullable<entities.GalleryPost['creation']>['kind'];
export const kinds = ['art', 'photo', 'cos', 'comic', 'review', 'other'] as const satisfies readonly ArtKind[];

// These topic pages also collect works by medium, even without a linked title.
export function topicGallery(tag: string): { kind: ArtKind } | { topic: string } {
	switch (tag) {
		case '插画': case '插畫': case 'イラスト': case 'illustration': return { kind: 'art' };
		case '摄影': case '攝影': case '写真': case 'photography': return { kind: 'photo' };
		case 'cos': case 'cosplay': case 'コスプレ': return { kind: 'cos' };
		case '漫画': case '漫畫': case 'comics': return { kind: 'comic' };
		default: return { topic: tag };
	}
}
