/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { In, type EntityManager } from 'typeorm';
import { parse } from 'mfm-js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { MiChannel } from '@/models/Channel.js';

// Store stable references. Only expose the current discussion destination to readers.
export async function resolveEventTarget(manager: EntityManager, target: string): Promise<string | null> {
	const channel = /^channel:([a-zA-Z0-9]+)$/.exec(target);
	if (channel) {
		return await manager.existsBy(MiChannel, { id: channel[1], isArchived: false }) ? target : null;
	}

	const work = /^work:([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})(?::([1-9][0-9]{0,3}))?$/.exec(target);
	let tag: string;
	if (work) {
		const entry = await manager.findOneBy(MiCommunityWork, {
			id: work[1], visible: true, matchState: In(['single', 'separate']),
		});
		if (!entry || (work[2] && Number(work[2]) > entry.episodes)) return null;
		tag = entry.tag + (work[2] ? '_ep' + work[2] : '');
	} else {
		if ((!target.startsWith('topic:') && !target.startsWith('album:')) || /_ep[0-9]+$/i.test(target.normalize('NFKC'))) return null;
		tag = target.slice(6);
	}
	tag = tag.normalize('NFKC').toLowerCase();
	if (!tag || tag.length > 128) return null;
	const nodes = parse('#' + tag);
	if (nodes.length !== 1 || nodes[0].type !== 'hashtag' || nodes[0].props.hashtag !== tag) return null;
	return (work?.[2] ? 'episode:' : target.startsWith('album:') ? 'album:' : 'topic:') + tag;
}
