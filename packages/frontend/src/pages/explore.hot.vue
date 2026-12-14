<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<section class="_panel _gaps_s" :class="$style.controls">
		<div>
			<button class="_button" :aria-pressed="!week" @click="week = false">{{ labels.today }}</button>
			<button class="_button" :aria-pressed="week" @click="week = true">{{ labels.week }}</button>
			<button class="_button" :aria-label="i18n.ts.reload" :disabled="loading" @click="load"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		</div>
		<small>{{ labels.rank }}</small>
	</section>
	<MkLoading v-if="loading"/>
	<MkError v-else-if="error" @retry="load"/>
	<MkResult v-else-if="!posts.length" type="empty" :text="labels.empty">
		<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
	</MkResult>
	<MkNote v-for="post in posts" v-else :key="post.id" :note="post" class="_panel" withHardMute/>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import MkNote from '@/components/MkNote.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import { rankPosts, startOfPeriod } from '@/utility/community-growth.js';
import { topicNames, topicQuery } from '@/utility/community-topics.js';

const labels = i18n.ts._communityGrowth;
const week = ref(false);
const loading = ref(false);
const error = ref(false);
const candidates = shallowRef<entities.Note[]>([]);
const posts = computed(() => rankPosts(candidates.value, startOfPeriod(week.value)));

async function load() {
	loading.value = true;
	error.value = false;
	try {
		const tags = topicNames((await misskeyApiGet('hashtags/trend')).map(item => item.tag));
		candidates.value = tags.length ? await misskeyApi('notes/search-by-tag', {
			query: topicQuery(tags), publicOnly: true, reply: false, renote: false, limit: 50, sinceDate: startOfPeriod(true), untilDate: Date.now(),
		}) : [];
	} catch {
		error.value = true;
	} finally {
		loading.value = false;
	}
}

void load();
</script>

<style lang="scss" module>
.controls {
	padding: 12px 16px;

	div {
		display: flex;
		gap: 6px;
	}

	button {
		border-radius: 20px;
		padding: 10px 14px;

		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: bold;
		}

		&:last-child {
			margin-inline-start: auto;
		}
	}

	small {
		opacity: .8;
		line-height: 1.6;
	}
}
</style>
