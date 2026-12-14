/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { parse } from 'mfm-js';
import { topicName } from './community-topics.js';

export function reportStatus(report: { resolved: boolean; resolvedAs: string | null }) {
	if (!report.resolved) return 'pending';
	if (report.resolvedAs === 'accept') return 'accepted';
	if (report.resolvedAs === 'reject') return 'rejected';
	return 'resolved';
}

export function eventTopic(text: string) {
	for (const node of parse(text.replaceAll('＃', '#'))) {
		if (node.type === 'hashtag') return topicName(node.props.hashtag);
	}
	return null;
}

export function startOfPeriod(week: boolean, now = new Date()) {
	return week ? now.getTime() - 7 * 86400000 : new Date(now).setHours(0, 0, 0, 0);
}

type RankedPost = { createdAt: string; reactionCount: number; repliesCount: number; renoteCount: number };

export function rankPosts<T extends RankedPost>(items: readonly T[], since: number) {
	const score = (post: T) => post.reactionCount + post.repliesCount + post.renoteCount;
	return items.filter(item => Date.parse(item.createdAt) >= since)
		.sort((a, b) => score(b) - score(a) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
