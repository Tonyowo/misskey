<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<MkLoading v-if="loading && !posts.length"/>
	<MkError v-else-if="error" @retry="load"/>
	<template v-else>
		<MkResult v-if="!visible.length" class="_panel" type="empty" emptyIcon="ti-sparkles" :text="i18n.ts.noNotes">
			<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
		</MkResult>
		<MkNote v-for="post in visible.slice(0, 2)" :key="post.id" :data-scroll-anchor="post.id" :note="post" class="_panel" :homeCard="homeCard" withHardMute/>
		<XArt :interests="interests" :notes="visible"/>
		<slot/>
		<MkNote v-for="post in visible.slice(2)" :key="post.id" :data-scroll-anchor="post.id" :note="post" class="_panel" :homeCard="homeCard" withHardMute/>
	</template>
</div>
</template>

<script lang="ts" setup>
import XArt from './gallery/discovery.vue';
import { computed, provide, onActivated, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkNote from '@/components/MkNote.vue';
import { discussionPreferences } from '@/utility/discussion-selection.js';
import { recommendationFeed } from '@/utility/discussion-picks.js';
import { canRemember, viewedPosts } from '@/utility/community-history.js';
import { recentDiscovery } from '@/composables/use-discovery-exposure.js';
import { useEventVisibility } from '@/composables/use-event-visibility.js';
import { authorFilter } from '@/utility/author-filter.js';
import { topicNames, topicQuery } from '@/utility/community-topics.js';
import { pickMenu, recommendationFeedback } from '@/utility/recommendation-feedback.js';
import * as os from '@/os.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const props = defineProps<{ homeCard?: boolean; refresh?: number }>();
const emit = defineEmits<{ busy: [loading: boolean] }>();
const loading = ref(false);
const error = ref(false);
const posts = shallowRef<entities.Note[]>([]);
const interests = shallowRef<string[]>([]);
const allowed = useEventVisibility();
const feedback = recommendationFeedback($i?.id ?? 'guest');
const visible = computed(() => {
	const skipped = new Set(feedback.items.value.map(item => item.post));
	return posts.value.filter(post => !skipped.has(post.id) && allowed(post) && !authorFilter.excludes(post.userId));
});
const labels = i18n.ts._communityGrowth;

function skip(id: string, tag?: string) {
	try {
		const undo = feedback.add(id, tag);
		os.toast(labels.pickHint, { label: i18n.ts._communitySafety.undo, run: () => {
			try {
				undo();
			} catch { os.toast(i18n.ts._communitySearch.storageError); }
		} });
	} catch { os.toast(i18n.ts._communitySearch.storageError); }
}

provide(pickMenu, note => {
	if (!$i || !posts.value.some(post => post.id === note.id)) return [];
	const tags = topicNames(note.tags ?? []);
	const skipPost = { icon: 'ti ti-eye-off', text: labels.skipPost, action: () => skip(note.id) };
	const item = { text: labels.skipPick, icon: 'ti ti-heart-off' };
	if (!tags.length) return [{ ...item, caption: labels.pickHint, action: skipPost.action }];
	return [{
		...item, type: 'parent',
		children: [
			{ ...skipPost, caption: labels.pickHint },
			{ type: 'divider' },
			{ type: 'label', text: labels.fewerPicks },
			...tags.map(tag => ({ icon: 'ti ti-hash', text: tag, action: () => skip(note.id, tag) })),
		],
	}];
});
let updated = 0;
let lastPreferences = '';
let request: AbortController | undefined;

async function loadSubscriptions(hidden: string[], signal: AbortSignal) {
	const registry = await misskeyApi<Record<string, unknown>>('i/registry/get-all', { scope: ['client', 'community', 'topics'] }, undefined, signal);
	const topics = topicNames(Object.values(registry)).filter(t => !hidden.includes(t)).slice(0, 100);
	const matches: entities.Note[] = [];
	if (topics.length && !signal.aborted) {
		const controller = new AbortController();
		const stop = () => controller.abort();
		const timer = window.setTimeout(stop, 1500);
		signal.addEventListener('abort', stop, { once: true });
		try {
			const rows = await misskeyApi('notes/search-by-tag', {
				query: topicQuery(topics), discovery: true, limit: 20,
			}, undefined, controller.signal);
			const since = Date.now() - 7 * 86400000;
			for (const row of rows) {
				if (Date.parse(row.createdAt) >= since && canRemember(row) && !row.renoteId && !row.replyId &&
					!row.channelId && !row.tags?.some(tag => /_ep[1-9][0-9]{0,3}$/u.test(tag))) matches.push(row);
			}
		} catch {
			// Keep the regular chart and topic affinity if the supplement fails.
		} finally {
			window.clearTimeout(timer);
			signal.removeEventListener('abort', stop);
		}
	}
	return { topics, matches };
}

async function load() {
	request?.abort();
	const controller = new AbortController();
	request = controller;
	const { signal } = controller;
	const timeout = window.setTimeout(() => controller.abort(), 15000);
	loading.value = true;
	emit('busy', true);
	error.value = false;
	const prefs = discussionPreferences();
	const { personalize, hidden } = prefs;
	try {
		const [discussion, chart, subscriptions] = await Promise.allSettled([
			misskeyApi('notes/featured', { discussions: true, personalize, limit: 24 }, undefined, signal),
			misskeyApi('notes/featured', { period: 'week', limit: 50 }, undefined, signal),
			personalize && $i ? loadSubscriptions(hidden, signal) : { topics: [], matches: [] },
		]);
		if (request !== controller) return;
		const { topics, matches } = subscriptions.status === 'fulfilled' ? subscriptions.value : { topics: [], matches: [] };
		const viewed = personalize ? viewedPosts($i?.id) : new Set<string>();
		if (personalize) for (const id of recentDiscovery()) viewed.add(id);
		feedback.refresh();
		const skipped = new Set(feedback.items.value.map(item => item.post));
		const reduced = new Set(feedback.items.value.flatMap(item => item.tag ? [item.tag] : []));
		const eligible = (post: entities.Note) => !skipped.has(post.id) && post.userId !== $i?.id && !post.deletedAt && allowed(post) && !authorFilter.excludes(post.userId);
		const next = recommendationFeed(
			chart.status === 'fulfilled' ? chart.value.filter(eligible) : [],
			discussion.status === 'fulfilled' ? discussion.value.filter(eligible) : [],
			{ interests: topics, hidden, viewed, reduced },
			matches.filter(eligible),
		);
		if (!next.length && (discussion.status === 'rejected' || chart.status === 'rejected')) {
			error.value = true;
			return;
		}
		interests.value = topics;
		posts.value = next;
		lastPreferences = JSON.stringify(prefs);
		updated = Date.now();
	} catch {
		if (request === controller) error.value = true;
	} finally {
		window.clearTimeout(timeout);
		if (request === controller) {
			loading.value = false;
			emit('busy', false);
		}
	}
}

watch(() => props.refresh, load, { immediate: true });
onActivated(() => {
	if (!loading.value && (Date.now() - updated >= 5 * 60000 || lastPreferences !== JSON.stringify(discussionPreferences()))) void load();
});
onUnmounted(() => {
	request?.abort();
	request = undefined;
});
</script>
