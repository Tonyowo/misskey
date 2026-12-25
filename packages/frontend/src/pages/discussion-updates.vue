<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="remaining.length || failed" class="_panel" :class="$style.panel">
	<div :class="$style.header">
		<h2><i class="ti ti-messages"></i> {{ i18n.ts._communityLayout.threadUpdates }}</h2>
		<button class="_button" :aria-label="i18n.ts.reload" @click="load"><i class="ti ti-refresh"></i></button>
	</div>
	<small>{{ labels.continueHint }}</small>
	<MkError v-if="failed" @retry="load"/>
	<MkA v-for="row in remaining" :key="row.note.id" :class="$style.row" :to="locationFor(row)">
		<MkAvatar :user="row.note.user" :class="$style.avatar" linkDisabled/>
		<div>
			<strong>{{ row.participated ? labels.participated : labels.newReplies }}</strong>
			<MkUserName :user="row.note.user"/>
			<small v-if="topicFor(row.note)"> · #{{ topicFor(row.note) }}</small>
			<span class="_nowrap">{{ summary(row.note) }}</span>
		</div>
		<i class="ti ti-chevron-right"></i>
	</MkA>
</section>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { discussionLabel } from '@/utility/discussion-post.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { getNoteSummary } from '@/utility/get-note-summary.js';
import { authorFilter } from '@/utility/author-filter.js';
import { useEventVisibility } from '@/composables/use-event-visibility.js';

const props = defineProps<{ tags: string[]; displayed?: ReadonlySet<string> }>();
const emit = defineEmits<{ updates: [Map<string, string>] }>();
const labels = i18n.ts._communityEvent;
const allowed = useEventVisibility();
const items = shallowRef<entities.NotesDiscussionUpdatesResponse>([]);
// Ignore late refreshes that contain already-read or deleted replies.
const readThrough = new Map<string, string>();
const removed = new Set<string>();

function currentUpdates(updates: entities.NotesDiscussionUpdatesResponse) {
	return updates.filter(row => !removed.has(row.note.id) && !removed.has(row.threadId) && !removed.has(row.commentId) &&
		row.commentId > (readThrough.get(row.note.id) ?? ''));
}

const rows = computed(() => items.value.filter(row => !authorFilter.excludes(row.note.userId) && allowed(row.note)));
const remaining = computed(() => rows.value.filter(row => !props.displayed?.has(row.note.id)));

function locationFor(row: entities.NotesDiscussionUpdatesResponse[number]) {
	return '/notes/' + row.note.id + '?comment=' + row.threadId + '&discussion=' + row.commentId;
}

watch(rows, value => emit('updates', new Map(value.map(row => [row.note.id, locationFor(row)]))), { immediate: true });
useGlobalEvent('discussionRead', (noteId, commentId) => {
	if (!active) return;
	if (pending && commentId > (readThrough.get(noteId) ?? '')) readThrough.set(noteId, commentId);
	items.value = items.value.filter(row => row.note.id !== noteId || row.commentId > commentId);
});
const failed = ref(false);
let request = 0;
let pending = false;

useGlobalEvent('noteDeleted', id => {
	if (pending) removed.add(id);
	items.value = items.value.filter(row => ![row.note.id, row.threadId, row.commentId].includes(id));
});
useGlobalEvent('authorExcluded', id => {
	items.value = items.value.filter(row => row.note.userId !== id);
});
useGlobalEvent('noteUpdated', note => {
	if (pending) removed.add(note.id);
	if (items.value.some(row => row.note.id === note.id)) {
		items.value = items.value.filter(row => row.note.id !== note.id);
		removed.delete(note.id);
		void load();
	}
});
let active = true;

function topicFor(note: entities.Note) {
	if (note.cw != null || note.hasReplyVisibleContent || note.isHidden || note.tags?.some(tag => parseEpisode(tag))) return null;
	return note.tags?.find(tag => props.tags.includes(tag));
}

function summary(note: entities.Note) {
	const tag = note.tags?.find(value => parseEpisode(value));
	if (tag) return discussionLabel(tag) + ' · ' + i18n.ts._portfolio.spoiler;
	return note.cw != null || note.hasReplyVisibleContent || note.isHidden ? i18n.ts._portfolio.spoiler : getNoteSummary(note).replace(/\s+/g, ' ');
}

async function load() {
	if (!active) return;
	const current = ++request;
	pending = true;
	failed.value = false;
	try {
		const result = await misskeyApi('notes/discussion-updates', { tags: props.tags }, undefined, AbortSignal.timeout(15000));
		if (request === current) items.value = currentUpdates(result);
	} catch {
		if (request === current) failed.value = true;
	} finally {
		if (request === current) {
			pending = false;
			removed.clear();
			readThrough.clear();
		}
	}
}

watch(() => JSON.stringify(props.tags), () => {
	items.value = [];
	void load();
}, { immediate: true });
onDeactivated(() => {
	request++;
	pending = false;
	removed.clear();
	readThrough.clear();
	items.value = [];
	active = false;
});
onActivated(() => {
	if (active) return;
	active = true;
	void load();
});
</script>

<style module lang="scss">
.panel {
	padding: 12px clamp(14px, 3vw, 22px);
	small { color: var(--MI_THEME-fgTransparentWeak); }
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	h2 { font-size: 17px; margin: 0; }
	i { color: var(--MI_THEME-accent); }
	button { width: 40px; height: 40px; }
}

.row {
	display: grid;
	grid-template-columns: 36px minmax(0, 1fr) 16px;
	align-items: center;
	gap: 10px;
	padding: 12px 0;

	+ .row { border-top: 1px solid var(--MI_THEME-divider); }
	div { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 13px; }
	strong { color: var(--MI_THEME-accent); margin-right: 8px; }
	div > span:last-child { display: block; margin-top: 4px; font-size: 15px; }
}

.avatar { width: 36px; height: 36px; }
</style>
