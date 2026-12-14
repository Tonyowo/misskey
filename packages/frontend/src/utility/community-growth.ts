/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { parse } from 'mfm-js';
import { topicName, topicPath } from './community-topics.js';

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

export const seasonCategories = [
	{ key: 'anime', prefix: '【活动】【番剧】', icon: 'ti ti-movie' },
	{ key: 'art', prefix: '【活动】【同人】', icon: 'ti ti-palette' },
	{ key: 'game', prefix: '【活动】【游戏】', icon: 'ti ti-device-gamepad' },
] as const;

type CommunityEvent = { id: string; title: string; text: string; forYou?: boolean };

// The communityEvents endpoint returns active, visible announcements newest first.
export function seasonHighlights(events: readonly CommunityEvent[]) {
	const visible = events.filter(event => !event.forYou && event.title.startsWith('【活动】'));
	const cards = seasonCategories.flatMap(({ key, prefix, icon }) => {
		const event = visible.find(item => item.title.startsWith(prefix) && item.title.slice(prefix.length).trim());
		if (!event) return [];
		const channel = /^\/channels\/([a-z0-9]+)$/i.exec(event.text.split('\n', 1)[0].trim())?.[1];
		const tag = eventTopic(event.text);
		const to = channel && channel !== 'new' ? '/channels/' + channel :
			tag ? topicPath(tag) : '/announcements/' + event.id;
		return [{ key, icon, title: event.title.slice(prefix.length).trim(), to }];
	});
	const ordinary = visible.find(event => !seasonCategories.some(kind => event.title.startsWith(kind.prefix)));
	return { cards, eventTitle: ordinary?.title.slice(4).trim() };
}
