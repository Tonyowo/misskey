<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="pick" class="_panel" :class="$style.panel">
	<MkA :to="'/notes/' + pick.id" :class="$style.link">
		<MkAvatar :user="pick.user" linkDisabled :class="$style.avatar"/>
		<div>
			<strong>{{ i18n.ts._communityLayout.discussions }}</strong>
			<div class="_nowrap">{{ pick.user.name || pick.user.username }} · {{ getNoteSummary(pick).replace(/\s+/gu, ' ') }}</div>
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
import { authorFilter } from '@/utility/author-filter.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { getNoteSummary } from '@/utility/get-note-summary.js';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';

const props = defineProps<{ notes: entities.Note[] }>();
const key = 'wowcool:plaza-discussion:' + $i?.id;
const candidate = shallowRef<entities.Note>();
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
	candidate.value = undefined;
	try {
		sessionStorage.setItem(key, '1');
	} catch { /* Storage can be disabled. */ }
}

const pick = computed(() => {
	const post = candidate.value;
	if (!post || authorFilter.excludes(post.userId)) return;
	return selectDiscussions([post], props.notes, prefs)[0];
});

if ($i && !dismissed()) {
	misskeyApi('notes/featured', { discussions: true, personalize: prefs.personalize, limit: 8 }, undefined, controller.signal).then(rows => {
		const eligible = rows.filter(n => canRemember(n) && !n.user.host && !n.renoteId && !n.replyId && !n.channelId &&
			n.user.verification?.kind !== 'official' && !n.tags?.some(tag => parseEpisode(tag)) && !authorFilter.excludes(n.userId));
		candidate.value = selectDiscussions(eligible, props.notes, prefs)[0];
	}).catch(() => { /* Keep the timeline usable offline. */ });
}
onUnmounted(() => controller.abort());
useGlobalEvent('noteDeleted', id => { if (candidate.value?.id === id) candidate.value = undefined; });
useGlobalEvent('noteUpdated', note => { if (candidate.value?.id === note.id) candidate.value = undefined; });
useGlobalEvent('authorExcluded', id => { if (candidate.value?.userId === id) candidate.value = undefined; });
</script>

<style lang="scss" module>
.panel {
	display: flex;
	align-items: center;
	padding: 12px 10px 12px 18px;
	gap: 8px;
	button { width: 40px; height: 40px; }
}

.link {
	flex: 1;
	min-width: 0;
	display: grid;
	grid-template-columns: 36px minmax(0, 1fr);
	align-items: center;
	gap: 12px;
	font-size: .93em;
	line-height: 1.65;
	strong { color: var(--MI_THEME-accent); }
}

.avatar { width: 36px; height: 36px; }
</style>
