<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.thread">
	<MkNote v-if="!authorOnly" :note="note" :postAuthorId="postAuthorId" compact/>
	<button v-if="!authorOnly && (note.repliesCount > 0 || loaded)" class="_button" :class="$style.loadReplies" :aria-expanded="expanded" @click="toggleReplies">
		<i aria-hidden="true" class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'"></i>
		{{ expanded ? i18n.ts._community.collapseReplies : i18n.tsx._community.expandReplies({ count: Math.max(note.repliesCount, replies.length) }) }}
	</button>
	<div v-if="loaded" v-show="expanded" :class="{ [$style.replies]: !authorOnly }">
		<MkNote v-for="reply in orderComments(replies, !!popular)" :key="reply.id" :note="reply" :postAuthorId="postAuthorId" :showReplyTarget="reply.replyId !== note.id" compact/>
		<MkInfo v-if="truncated" warn>{{ i18n.ts._community.threadLimit }}</MkInfo>
		<MkError v-if="error" @retry="loadReplies"/>
		<MkLoading v-else-if="loading"/>
		<MkButton v-else-if="hasMore" @click="loadReplies">{{ i18n.ts._community.olderReplies }}</MkButton>
		<MkResult v-else-if="replies.length === 0" type="empty"/>
	</div>
</div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { entities } from 'misskey-js';
import { orderComments } from '@/utility/community-content.js';
import MkNote from '@/components/MkNote.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { useGlobalEvent } from '@/events.js';

const props = defineProps<{
	note: entities.Note;
	postAuthorId?: string;
	authorOnly?: boolean;
	oldestFirst?: boolean;
	popular?: boolean;
}>();
const expanded = ref(false);
const replies = ref<entities.Note[]>([]);
const loaded = ref(false);
const loading = ref(false);
const hasMore = ref(true);
const truncated = ref(false);
const error = ref(false);
const threadNoteIds = new Set([props.note.id]);
let cursor: string | undefined;
let reloadPending = false;

onMounted(() => {
	if (props.authorOnly) void loadReplies();
});

function toggleReplies() {
	if (loaded.value) expanded.value = !expanded.value;
	else void loadReplies();
}

useGlobalEvent('notePosted', posted => {
	if (posted.replyId == null || (!threadNoteIds.has(posted.replyId) && !(props.authorOnly && posted.userId === props.postAuthorId))) return;
	reloadPending = true;
	if (!loading.value) void reloadReplies();
});

async function reloadReplies() {
	reloadPending = false;
	replies.value = [];
	cursor = undefined;
	await loadReplies();
}

async function loadReplies() {
	if (loading.value) return;
	loading.value = true;
	loaded.value = true;
	expanded.value = true;
	error.value = false;
	try {
		const response = await misskeyApi('notes/replies-thread', {
			noteId: props.note.id,
			limit: 20,
			authorOnly: props.authorOnly,
			oldestFirst: props.oldestFirst,
			...(props.oldestFirst ? { sinceId: cursor } : { untilId: cursor }),
		});
		for (const reply of response.items) threadNoteIds.add(reply.id);
		replies.value.push(...response.items.filter(item => !replies.value.some(existing => existing.id === item.id)));
		cursor = response.nextCursor ?? undefined;
		hasMore.value = response.hasMore;
		truncated.value = response.truncated;
	} catch { error.value = true; } finally {
		loading.value = false;
		if (reloadPending) void reloadReplies();
	}
}
</script>

<style module lang="scss">
.thread + .thread {
	border-top: 1px solid var(--MI_THEME-divider);
}

.loadReplies {
	margin-inline-start: 58px;
	padding: 6px 4px 10px;
	font-size: 0.9em;
	color: var(--MI_THEME-accent);
}

.replies {
	margin-inline-start: 30px;
	border-inline-start: 2px solid var(--MI_THEME-divider);
}
</style>
