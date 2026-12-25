<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="picks.length" class="_panel" :class="$style.panel">
	<strong>{{ i18n.ts._communityLayout.discussions }}</strong>
	<MkA v-for="pick in picks" :key="pick.id" :to="'/notes/' + pick.id" :class="$style.link">
		<MkAvatar :user="pick.user" linkDisabled :class="$style.avatar"/>
		<div>
			<div :class="$style.byline">
				<strong class="_nowrap">{{ pick.user.name || pick.user.username }}</strong>
				<MkTime :time="pick.createdAt"/>
			</div>
			<div :class="$style.summary">{{ getNoteSummary(pick).replace(/\s+/gu, ' ') }}</div>
		</div>
	</MkA>
	<button class="_button" type="button" :aria-label="i18n.ts.close" @click="dismiss"><i class="ti ti-x" aria-hidden="true"></i></button>
</div>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { discussionPreferences, selectDiscussions } from '@/utility/discussion-selection.js';
import { canRemember } from '@/utility/community-history.js';
import { recentDiscovery } from '@/composables/use-discovery-exposure.js';
import { recommendationFeedback } from '@/utility/recommendation-feedback.js';
import { authorFilter } from '@/utility/author-filter.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { getNoteSummary } from '@/utility/get-note-summary.js';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';

const props = defineProps<{ notes: entities.Note[] }>();
const key = 'wowcool:plaza-discussion:' + $i?.id;
const candidates = shallowRef<entities.Note[]>([]);
const controller = new AbortController();
const prefs = discussionPreferences();

function dismissed() {
	try {
		return sessionStorage.getItem(key) === '1';
	} catch {
		return false;
	}
}

function dismiss() {
	candidates.value = [];
	try {
		sessionStorage.setItem(key, '1');
	} catch { /* Storage can be disabled. */ }
}

const picks = computed(() => {
	if (!candidates.value.length) return [];
	return selectDiscussions(candidates.value.filter(post => !authorFilter.excludes(post.userId)), props.notes, prefs);
});

if ($i && !dismissed()) {
	misskeyApi('notes/featured', { discussions: true, personalize: prefs.personalize, limit: 8 }, undefined, controller.signal).then(rows => {
		const recent = prefs.personalize ? recentDiscovery() : new Set<string>();
		const skips = recommendationFeedback($i?.id ?? 'guest').items.value;
		candidates.value = rows.filter(n => !recent.has(n.id) && !skips.some(item => item.post === n.id || (item.tag && n.tags?.includes(item.tag))) &&
			canRemember(n) && !n.user.host && !n.renoteId && !n.replyId && !n.channelId &&
			n.user.verification?.kind !== 'official' && !n.tags?.some(tag => parseEpisode(tag)) && !authorFilter.excludes(n.userId));
	}).catch(() => { /* Keep the timeline usable offline. */ });
}
onUnmounted(() => controller.abort());

function removePost(id: string) {
	candidates.value = candidates.value.filter(post => post.id !== id);
}

useGlobalEvent('noteDeleted', removePost);
useGlobalEvent('noteUpdated', note => removePost(note.id));
useGlobalEvent('authorExcluded', id => {
	candidates.value = candidates.value.filter(post => post.userId !== id);
});
</script>

<style lang="scss" module>
.panel {
	display: grid;
	grid-template-columns: minmax(0, 1fr) 40px;
	align-items: center;
	padding: 4px 12px 14px 16px;
	> strong { font-size: .93em; }
	gap: 8px;
	button { grid-area: 1 / 2; width: 40px; height: 40px; }
}

.link {
	grid-column: 1 / -1;
	padding: 4px 4px 4px 0;
	min-height: 44px;
	min-width: 0;
	display: grid;
	grid-template-columns: 36px minmax(0, 1fr);
	align-items: start;
	gap: 12px;
	font-size: .93em;
	line-height: 1.65;
	> div { min-width: 0; }
	&:hover { text-decoration: none; }
	&:hover .summary { color: var(--MI_THEME-accent); }
}

.byline {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	> :last-child { flex-shrink: 0; font-size: .9em; color: var(--MI_THEME-fg); opacity: .75; }
}

.summary {
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
	overflow-wrap: anywhere;
}

.avatar { width: 36px; height: 36px; }
</style>
