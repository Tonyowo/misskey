/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { parse } from 'mfm-js';
import { topicName, topicNames, topicPath } from './community-topics.js';

export function reportStatus(report: { resolved: boolean; resolvedAs: string | null }) {
	if (!report.resolved) return 'pending';
	if (report.resolvedAs === 'accept') return 'accepted';
	if (report.resolvedAs === 'reject') return 'rejected';
	return 'resolved';
}

function eventChannel(text: string, target?: string | null) {
	const channel = target == null ? /^\/channels\/([a-z0-9]+)$/i.exec(text.split('\n', 1)[0].trim())?.[1]
		: /^channel:([a-z0-9]+)$/i.exec(target)?.[1];
	return channel && channel !== 'new' ? channel : null;
}

export function eventTopic(text: string, target?: string | null) {
	if (eventChannel(text, target)) return null;
	if (target != null) return /^(?:episode|topic|album):/.test(target) ? topicName(target.split(':')[1]) : null;
	for (const node of parse(text.replaceAll('＃', '#'))) {
		if (node.type === 'hashtag') return topicName(node.props.hashtag);
	}
	return null;
}

export function startOfPeriod(week: boolean, now = new Date()) {
	return now.getTime() - (week ? 7 : 1) * 86400000;
}

type Discussion = { hasReplyVisibleContent?: boolean; reactionCount: number; repliesCount: number };

export function discussionScore(post: Discussion) {
	return post.reactionCount + (post.hasReplyVisibleContent ? 0 : post.repliesCount);
}

type RankedPost = Discussion & { createdAt: string; renoteCount: number };

export function rankPosts<T extends RankedPost>(items: readonly T[], since: number) {
	const score = (post: T) => discussionScore(post) + post.renoteCount;
	return items.filter(item => Date.parse(item.createdAt) >= since)
		.sort((a, b) => score(b) - score(a) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export const seasonCategories = [
	{ key: 'anime', prefix: '【活动】【番剧】', icon: 'ti ti-movie' },
	{ key: 'art', prefix: '【活动】【同人】', icon: 'ti ti-palette' },
	{ key: 'game', prefix: '【活动】【游戏】', icon: 'ti ti-device-gamepad' },
] as const;

type CommunityEvent = { id: string; title: string; text: string; imageUrl?: string | null; eventTarget?: string | null; forYou?: boolean };

export type Interest = typeof seasonCategories[number]['key'];

export function discoveryTopics(events: readonly CommunityEvent[]) {
	const groups: Record<Interest, string[]> = { anime: [], art: [], game: [] };
	for (const event of events) {
		if (event.forYou) continue;
		const kind = seasonCategories.find(item => event.title.startsWith(item.prefix));
		if (!kind || !event.title.slice(kind.prefix.length).trim()) continue;
		const tag = eventTopic(event.text, event.eventTarget);
		if (tag) groups[kind.key].push(tag);
	}
	for (const { key } of seasonCategories) {
		groups[key] = topicNames([...groups[key]]);
	}
	return groups;
}

export function isCommunityEvent(event: Pick<CommunityEvent, 'title' | 'forYou' | 'eventTarget'>) {
	return !event.forYou && event.title.startsWith('【活动】') &&
		(event.eventTarget?.startsWith('album:') || !seasonCategories.some(kind => event.title.startsWith(kind.prefix)));
}

// The communityEvents endpoint returns active, visible announcements newest first.
export function seasonHighlights(events: readonly CommunityEvent[]) {
	const visible = events.filter(event => !event.forYou && event.title.startsWith('【活动】'));
	const cards = seasonCategories.flatMap(({ key, prefix, icon }) => {
		const event = visible.find(item => item.title.startsWith(prefix) && item.title.slice(prefix.length).trim());
		if (!event) return [];
		const tag = eventTopic(event.text, event.eventTarget);
		const to = tag && !event.eventTarget?.startsWith('album:') ? topicPath(tag) : '/announcements/' + event.id;
		return [{ key, icon, tag, imageUrl: event.imageUrl, title: event.title.slice(prefix.length).trim(), to }];
	});
	const ordinary = visible.find(isCommunityEvent);
	return { cards, eventTitle: ordinary?.title.slice(4).trim(), eventImage: ordinary?.imageUrl, eventId: ordinary?.id };
}

export function recentDiscussions<T extends RankedPost & { id: string }>(items: readonly T[], since: number, until: number) {
	return [...new Map(items.map(item => [item.id, item])).values()]
		.filter(item => Date.parse(item.createdAt) >= since && Date.parse(item.createdAt) <= until)
		.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id))
		.slice(0, 50);
}

export function hasHotSample(posts: readonly RankedPost[]) {
	return posts.length >= 5 && posts.some(post => discussionScore(post) + post.renoteCount > 0);
}

type Candidate = { userId: string; id: string | number; tags?: string[] };

export function canTune(notes: readonly Candidate[], topics: readonly string[]) {
	return notes.length >= 20 && new Set(notes.map(n => n.userId)).size >= 5 &&
		notes.some(note => note.tags?.some(tag => topics.includes(tag.normalize('NFKC').toLowerCase())));
}

// Only permute a single API page. Paginator takes its cursor from the minimum ID.
export function balanceRecommendations<T extends Candidate>(notes: readonly T[], previous: readonly T[] = [], topics: readonly string[] = [], viewed = new Set<string>()): T[] {
	const recent = previous.slice(-10).map(n => n.userId);
	const pending = notes.map(note => ({
		note,
		priority: viewed.has(String(note.id)) ? -1 : note.tags?.some(tag => topics.includes(tag.normalize('NFKC').toLowerCase())) ? 1 : 0,
	})).sort((a, b) => b.priority - a.priority);
	const result: T[] = [];
	while (pending.length) {
		const counts = new Map<string, number>();
		for (const id of recent) counts.set(id, (counts.get(id) ?? 0) + 1);
		const cost = (id: string) => (counts.get(id) ?? 0) + (recent.at(-1) === id ? 11 : 0);
		const best = pending.reduce((a, b) => cost(b.note.userId) < cost(a.note.userId) ? b : a);
		pending.splice(pending.indexOf(best), 1);
		result.push(best.note);
		recent.push(best.note.userId);
		if (recent.length > 10) recent.shift();
	}
	return result;
}

// Keep a discovery slot even when several subscriptions have new posts.
export function topicMix<T extends Candidate>(preferred: readonly T[], recent: readonly T[], hidden: readonly string[]) {
	const excluded = new Set(hidden);
	const seen = new Set<T['id']>();
	const result: T[] = [];
	const take = (post?: T) => {
		if (!post || seen.has(post.id) || post.tags?.some(tag => excluded.has(tag.normalize('NFKC').toLowerCase()))) return;
		seen.add(post.id);
		result.push(post);
	};
	for (let i = 0; i < Math.max(preferred.length, recent.length); i++) {
		take(preferred[i]);
		take(recent[i]);
	}
	return balanceRecommendations(result);
}
