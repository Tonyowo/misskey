<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<section class="_panel" :class="$style.controls" :aria-busy="loading">
		<div>
			<button class="_button" :aria-pressed="!week" @click="emit('change', false)">{{ labels.dayRange }}</button>
			<button class="_button" :aria-pressed="week" @click="emit('change', true)">{{ labels.weekRange }}</button>
			<button class="_button" :class="$style.rule" :aria-expanded="expanded" @click="expanded = !expanded">{{ labels.rankingRule }} <i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i></button>
			<button class="_button" :aria-label="i18n.ts.reload" :disabled="loading" @click="load"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		</div>
		<small v-if="expanded">{{ labels.rank }}</small>
	</section>
	<MkLoading v-if="loading"/>
	<MkError v-else-if="error" @retry="load"/>
	<MkResult v-else-if="!posts.length && !discussions.length" class="_panel" type="empty" emptyIcon="ti-flame" :text="labels.empty">
		<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
	</MkResult>
	<template v-else>
		<MkNote v-for="post in lead" :key="post.id" :data-scroll-anchor="post.id" :note="post" class="_panel" :homeCard="homeCard" withHardMute/>
		<template v-if="discussions.length">
			<h2 :class="$style.heading">{{ i18n.ts._communityLayout.discussions }}</h2>
			<MkNote v-for="post in discussions" :key="post.id" :data-scroll-anchor="post.id" :note="post" class="_panel" :homeCard="homeCard" withHardMute/>
			<h2 v-if="!weekPreview && remaining.length" :class="$style.heading">{{ i18n.ts._communitySearch.popular }}</h2>
		</template>
		<div v-if="weekPreview && posts.length" :class="$style.preview" role="status">
			<span>{{ labels.empty }}</span>
			<button class="_button" type="button" @click="emit('change', true)">{{ labels.weekRange }} · {{ i18n.ts._communitySearch.popular }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
		</div>
		<MkNote v-for="post in remaining" :key="post.id" :data-scroll-anchor="post.id" :note="post" class="_panel" :homeCard="homeCard" withHardMute/>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onActivated, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkNote from '@/components/MkNote.vue';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';
import { discussionPicks } from '@/utility/discussion-picks.js';
import { viewedPosts } from '@/utility/community-history.js';
import { topicNames } from '@/utility/community-topics.js';
import { hideList, matchHiddenNote } from '@/utility/temporary-hide.js';
import { checkNoteWordMute } from '@/composables/use-note.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const labels = i18n.ts._communityGrowth;
const props = defineProps<{ homeCard?: boolean; week: boolean }>();
const emit = defineEmits<{ change: [week: boolean] }>();
const loading = ref(false);
const error = ref(false);
const posts = shallowRef<entities.Note[]>([]);
const weekPreview = ref(false);
const discussions = shallowRef<entities.Note[]>([]);
const lead = computed(() => weekPreview.value ? [] : posts.value.slice(0, 3));
const remaining = computed(() => posts.value.slice(lead.value.length));
const expanded = ref(false);
let updated = 0;
let request: AbortController | undefined;

function preferences() {
	try {
		const saved = miLocalStorage.getItemAsJson(`topicPicks:${$i?.id ?? 'guest'}`);
		return { personalize: !!$i && saved?.personal !== false, hidden: Array.isArray(saved?.hidden) ? topicNames(saved.hidden) : [] };
	} catch {
		return { personalize: false, hidden: [] };
	}
}

async function load() {
	request?.abort();
	request = new AbortController();
	const { signal } = request;
	loading.value = true;
	error.value = false;
	const controller = request;
	const timeout = window.setTimeout(() => controller.abort(), 20000);
	try {
		const { personalize, hidden } = preferences();
		const suggestions = props.week ? [] : misskeyApi('notes/featured', { discussions: true, personalize, limit: 8 }, undefined, signal).catch(() => []);
		const result = await misskeyApi('notes/featured', { period: props.week ? 'week' : 'day', limit: 50 }, undefined, signal);
		if (request?.signal !== signal) return;
		const preview = !props.week && !result.length;
		const list = preview ? await misskeyApi('notes/featured', { period: 'week', limit: 3 }, undefined, signal) : result;
		if (request?.signal !== signal) return;
		const candidates = await suggestions;
		if (request?.signal !== signal) return;
		const viewed = viewedPosts(personalize ? $i?.id : undefined);
		const rules = hideList()?.rules.value ?? [];
		const eligible = candidates.filter(post => !viewed.has(post.id) && !post.isHidden && (!$i ||
			(!matchHiddenNote(post, $i.id, rules) && !checkNoteWordMute(post, $i, $i.mutedWords) && !checkNoteWordMute(post, $i, $i.hardMutedWords))));
		discussions.value = discussionPicks(eligible, { displayed: list, hidden, limit: 2 });
		weekPreview.value = preview;
		posts.value = list;
		updated = Date.now();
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
onUnmounted(() => {
	request?.abort();
	request = undefined;
});
</script>

<style lang="scss" module>
.heading {
	margin: 0;
	padding: 0 12px;
	font-size: 1em;
	font-weight: bold;
	color: var(--MI_THEME-fg);
}

.preview {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	padding: 0 12px;
	font-size: 13px;
	color: var(--MI_THEME-fgTransparentWeak);

	button {
		min-height: 40px;
		color: var(--MI_THEME-accent);
		font-weight: bold;
	}
}

.controls {
	padding: 6px 12px;
	container-type: inline-size;
	box-shadow: var(--home-shadow);

	button.rule {
		margin-inline-start: auto;
		padding-inline: 3px;
		font-size: 13px;
		color: var(--MI_THEME-fg);
	}

	.rule + button {
		min-width: 44px;
		font-size: 17px;
	}

	div {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	button {
		border-radius: 20px;
		padding: 8px 10px;
		min-height: 44px;

		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: bold;
		}
	}

	@container (max-width: 330px) {
		div { gap: 0; }
		button {
			padding-inline: 6px;
			font-size: .93rem;
		}
	}

	small {
		display: block;
		padding: 6px 10px;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		line-height: 1.6;
	}
}
</style>
