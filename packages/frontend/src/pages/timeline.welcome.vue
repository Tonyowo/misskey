<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.welcome">
	<section class="_panel" :class="$style.panel">
		<header>
			<i class="ti ti-users" aria-hidden="true"></i>
			<strong>{{ labels.findPeers }}</strong>
			<MkA to="/explore#users">{{ i18n.ts._communityGrowth.start }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<p>{{ i18n.ts._community.emptyFollowing }}</p>
		<div :class="$style.tags">
			<MkA v-for="tag in interests.slice(0, 3)" :key="tag" class="_nowrap" :to="topicPath(tag)">#{{ tag }}</MkA>
			<MkA to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
		</div>
		<template v-if="!sidebar">
			<MkLoading v-if="busy"/>
			<button v-else-if="error" type="button" class="_textButton" @click="recommend">{{ i18n.ts.retry }}</button>
			<MkCreatorRow v-for="item in people.slice(0, 2)" :key="item.user.id" :item="item" compact/>
		</template>
	</section>
	<XArt :interests="interests" :notes="posts"/>
	<template v-if="posts.length">
		<header>
			<i class="ti ti-messages" aria-hidden="true"></i>
			<strong>{{ prefs.personalize ? labels.suggestedDiscussions : labels.discussions }}</strong>
			<MkA to="/explore#topics">{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<MkNote v-for="post in posts" :key="post.id" :data-scroll-anchor="post.id" :note="post" class="_panel" homeCard withHardMute/>
	</template>
	<button v-else-if="failed" type="button" class="_textButton" @click="load">{{ labels.discussions }} · {{ i18n.ts.retry }}</button>
</div>
</template>

<script lang="ts" setup>
import XArt from './gallery/discovery.vue';
import { computed, inject, onActivated, onDeactivated, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import MkNote from '@/components/MkNote.vue';
import MkCreatorRow from '@/components/MkCreatorRow.vue';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { useCreatorSuggestions } from '@/composables/use-creator-suggestions.js';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { discussionPreferences, selectDiscussions } from '@/utility/discussion-selection.js';
import { topicPath } from '@/utility/community-topics.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const labels = i18n.ts._communityLayout;
const sidebar = inject('communitySidebarSearch', ref(false));
const prefs = shallowRef(discussionPreferences());
const { topics, loading } = useTopicSubscriptions();
const interests = computed(() => prefs.value.personalize ? topics.value.filter(tag => !prefs.value.hidden.includes(tag)) : []);
const { people, busy, error, recommend } = useCreatorSuggestions(() => sidebar.value || loading.value ? null : interests.value);
const candidates = shallowRef<entities.Note[]>([]);
const failed = ref(false);
const posts = computed(() => selectDiscussions(candidates.value, [], prefs.value));
let request: AbortController | undefined;
let active = false;
let initialized = false;

async function load() {
	request?.abort();
	const controller = new AbortController();
	request = controller;
	failed.value = false;
	const timeout = window.setTimeout(() => controller.abort(), 15000);
	try {
		const result = await misskeyApi('notes/featured', { discussions: true, personalize: prefs.value.personalize, limit: 8 }, undefined, controller.signal);
		if (request === controller) candidates.value = result.filter(note => note.userId !== $i?.id);
	} catch {
		if (request === controller) failed.value = true;
	} finally {
		window.clearTimeout(timeout);
		if (request === controller) request = undefined;
	}
}

function activate() {
	if (active) return;
	active = true;
	if (initialized) prefs.value = discussionPreferences();
	initialized = true;
	void load();
}

function stop() {
	active = false;
	request?.abort();
	request = undefined;
	candidates.value = [];
}

function drop(id: string) {
	candidates.value = candidates.value.filter(note => note.id !== id);
}

useGlobalEvent('noteDeleted', drop);
useGlobalEvent('noteUpdated', note => drop(note.id));
useGlobalEvent('authorExcluded', id => {
	candidates.value = candidates.value.filter(note => note.userId !== id);
	if (request) void load();
});
onMounted(activate);
onActivated(activate);
onDeactivated(stop);
onUnmounted(stop);
</script>

<style lang="scss" module>
.welcome {
	display: flex;
	flex-direction: column;
	gap: var(--home-gap);

	> header { padding: 4px 12px 0; }
	> header, .panel > header {
		display: flex;
		align-items: center;
		gap: 8px;

		> i { color: var(--MI_THEME-accent); font-size: 1.25em; }
		a { margin-left: auto; font-size: 0.9em; color: var(--MI_THEME-fgTransparentWeak); }
	}
}

.panel {
	padding: clamp(14px, 3vw, 22px);
	box-shadow: var(--home-shadow);

	p { font-size: 0.94em; line-height: 1.6; margin: 10px 0; }
}

.tags {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	a {
		max-width: 100%;
		padding: 8px 12px;
		font-size: 0.9em;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		border-radius: 999px;
	}
}
</style>
