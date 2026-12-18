/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as mfm from 'mfm-js';
import { unique } from '@/utility/array.js';

// unique without hash
// [ http://a/#1, http://a/#2, http://b/#3 ] => [ http://a/#1, http://b/#3 ]
const removeHash = (x: string) => x.replace(/#[^#]*$/, '');

// Match the same fragment grouping used when rendering inline cards.
export function hasInlinePreview(anchor: Element, url: string): boolean {
	const cards = anchor.closest('[data-preview-scope]')?.querySelectorAll(':scope > [data-inline-previews] > [data-preview-url]');
	if (!cards?.length) return false;
	const target = removeHash(url);
	return Array.from(cards).some(card => removeHash(card.getAttribute('data-preview-url') ?? '') === target);
}

export function extractUrlFromMfm(nodes: mfm.MfmNode[], respectSilentFlag = true): string[] {
	const urlNodes = mfm.extract(nodes, (node) => {
		return (node.type === 'url') || (node.type === 'link' && (!respectSilentFlag || !node.props.silent));
	}) as mfm.MfmUrl[];
	const urls: string[] = unique(urlNodes.map(x => x.props.url));

	return urls.reduce((array, url) => {
		const urlWithoutHash = removeHash(url);
		if (!array.map(x => removeHash(x)).includes(urlWithoutHash)) array.push(url);
		return array;
	}, [] as string[]);
}
