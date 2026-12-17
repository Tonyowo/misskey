<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<section class="_panel" :class="$style.controls" :aria-busy="loading">
		<div :class="$style.heading">
			<strong><i class="ti ti-flame" aria-hidden="true"></i> {{ labels.hotTitle }}</strong>
			<small role="status">{{ loading ? i18n.ts.loading : snapshot }}</small>
		</div>
		<div>
			<button class="_button" :aria-pressed="!week" @click="emit('change', false)">{{ labels.dayRange }}</button>
			<button class="_button" :aria-pressed="week" @click="emit('change', true)">{{ labels.weekRange }}</button>
			<button v-if="!loading && !error && !latest && posts.length" class="_button" :class="$style.rule" :aria-expanded="expanded" @click="expanded = !expanded">{{ labels.rankingRule }} <i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i></button>
			<button class="_button" :aria-label="i18n.ts.reload" :disabled="loading" @click="load"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		</div>
		<small v-if="!loading && !error && latest && posts.length">{{ labels.latest }}</small>
		<small v-else-if="expanded && !loading && !error && posts.length">{{ labels.rank }}</small>
	</section>
	<MkLoading v-if="loading"/>
	<MkError v-else-if="error" @retry="load"/>
	<MkResult v-else-if="!posts.length" type="empty" :text="labels.empty">
		<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
	</MkResult>
	<MkNote v-for="post in posts" v-else :key="post.id" :data-scroll-anchor="post.id" :note="post" class="_panel" :homeCard="homeCard" withHardMute/>
</div>
</template>

<script lang="ts" setup>
import { onActivated, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkNote from '@/components/MkNote.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import { isAvailableBasicTimeline } from '@/timelines.js';
import { hasHotSample, rankPosts, recentDiscussions, startOfPeriod } from '@/utility/community-growth.js';
import { topicNames, topicQuery } from '@/utility/community-topics.js';

const labels = i18n.ts._communityGrowth;
const props = defineProps<{ homeCard?: boolean; week: boolean }>();
const emit = defineEmits<{ change: [week: boolean] }>();
const loading = ref(false);
const error = ref(false);
const posts = shallowRef<entities.Note[]>([]);
const latest = ref(false);
const expanded = ref(false);
const snapshot = ref('');
let updated = 0;
let request: AbortController | undefined;

async function load() {
	request?.abort();
	request = new AbortController();
	const { signal } = request;
	const untilDate = Date.now();
	const sinceDate = startOfPeriod(props.week, new Date(untilDate));
	const range = { sinceDate, untilDate, limit: 50 };
	loading.value = true;
	error.value = false;
	snapshot.value = '';
	const controller = request;
	const timeout = window.setTimeout(() => controller.abort(), 20000);
	try {
		const tags = topicNames((await misskeyApiGet('hashtags/trend', {}, signal)).map(item => item.tag));
		const sample = tags.length ? recentDiscussions(await misskeyApi('notes/search-by-tag', {
			...range, query: topicQuery(tags), publicOnly: true, reply: false, renote: false,
		}, undefined, signal), sinceDate, untilDate) : [];
		const fallback = !hasHotSample(sample);
		let candidates = sample;
		if (fallback && isAvailableBasicTimeline('local')) {
			try {
				const local = await misskeyApi('notes/local-timeline', { ...range, withRenotes: false, withReplies: false }, undefined, signal);
				candidates = recentDiscussions([...sample, ...local.filter(post => post.visibility === 'public' && !post.replyId && !post.renoteId && !post.channelId)], sinceDate, untilDate);
			} catch (err) {
				if (!sample.length || signal.aborted) throw err;
			}
		}
		if (request?.signal !== signal) return;
		latest.value = fallback;
		posts.value = fallback ? candidates : rankPosts(sample, sinceDate);
		updated = untilDate;
		const time = new Date(updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
		snapshot.value = i18n.tsx._communityGrowth.snapshot({ n: sample.length, time });
	} catch {
		if (request?.signal === signal) error.value = true;
	} finally {
		window.clearTimeout(timeout);
		if (request?.signal === signal) loading.value = false;
	}
}

watch(() => props.week, load, { immediate: true });
onActivated(() => {
	if (!loading.value && Date.now() - updated >= 5 * 60000) void load();
});
onUnmounted(() => request?.abort());
</script>

<style lang="scss" module>
.controls {
	padding: 14px 16px;
	box-shadow: var(--home-shadow);

	.heading {
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		margin-bottom: 8px;

		i {
			color: var(--MI_THEME-accent);
		}
	}

	button.rule {
		margin-inline-start: auto;
		padding-inline: 3px;
		font-size: 13px;
		color: var(--MI_THEME-fg);
	}

	.rule + button {
		margin-inline-start: 0;
	}

	div {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	button {
		border-radius: 20px;
		padding: 8px 10px;
		min-height: 42px;

		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: bold;
		}

		&:last-child {
			min-width: 42px;
			margin-inline-start: auto;
		}
	}

	small {
		opacity: .8;
		line-height: 1.6;
	}
}
</style>
