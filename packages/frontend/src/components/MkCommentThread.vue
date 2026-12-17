<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.thread" :data-comment-thread="note.id">
	<MkNote v-if="!authorOnly" :data-comment-id="note.id" :note="note" :postAuthorId="postAuthorId" compact>
		<template #replyPreview>
			<MkNote
				v-if="showPreview"
				:note="replies[0]" :postAuthorId="postAuthorId" compact replyPreview
				@expandReply="toggleReplies"
			/>
		</template>
	</MkNote>
	<button v-if="!authorOnly && (note.repliesCount > 0 || loaded)" class="_button" :class="$style.loadReplies" :aria-expanded="expanded" @click="toggleReplies">
		<i aria-hidden="true" class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'"></i>
		{{ expanded ? i18n.ts._community.collapseReplies : i18n.tsx._community.expandReplies({ count: Math.max(note.repliesCount, replies.length) }) }}
	</button>
	<div v-if="loaded && !showPreview" v-show="expanded" :class="{ [$style.replies]: !authorOnly }">
		<MkNote v-for="reply in orderComments(visibleReplies, !!popular)" :key="reply.id" :data-comment-id="reply.id" :note="reply" :postAuthorId="postAuthorId" :showReplyTarget="reply.replyId !== note.id" compact/>
		<MkInfo v-if="truncated" warn>{{ i18n.ts._community.threadLimit }}</MkInfo>
		<MkError v-if="error" @retry="loadReplies()"/>
		<MkLoading v-else-if="loading"/>
		<MkButton v-else-if="hasMore" @click="loadReplies()">{{ i18n.ts._community.olderReplies }}</MkButton>
		<MkResult v-else-if="visibleReplies.length === 0" type="empty" :text="authorOnly ? i18n.ts._community.noAuthorComments : undefined"/>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { entities } from 'misskey-js';
import { orderComments, otherComments } from '@/utility/community-content.js';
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
	excludedId?: string;
	preview?: boolean;
	resumeReplyId?: string;
	oldestFirst?: boolean;
	popular?: boolean;
}>();
const expanded = ref(false);
const replies = ref<entities.Note[]>([]);
const visibleReplies = computed(() => otherComments(replies.value, props.excludedId));
const showPreview = computed(() => !expanded.value && props.preview && replies.value.length === 1 && replies.value[0].replyId === props.note.id);
const loaded = ref(false);
const loading = ref(false);
const hasMore = ref(true);
const truncated = ref(false);
const error = ref(false);
const threadNoteIds = new Set([props.note.id]);
let cursor: string | undefined;
let reloadPending = false;

onMounted(() => {
	if (props.authorOnly || props.resumeReplyId) void loadReplies();
	else if (props.preview && props.note.repliesCount === 1) void loadReplies(false);
});

function toggleReplies() {
	if (error.value && !expanded.value) void loadReplies();
	else if (loaded.value) expanded.value = !expanded.value;
	else void loadReplies();
}

// The preview and full reply share this cache across expand/collapse.
useGlobalEvent('noteUpdated', updated => {
	const index = replies.value.findIndex(reply => reply.id === updated.id);
	if (index !== -1) replies.value[index] = updated;
});

useGlobalEvent('noteDeleted', id => {
	const index = replies.value.findIndex(reply => reply.id === id);
	if (index !== -1) replies.value.splice(index, 1);
});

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

async function loadReplies(open = true) {
	if (loading.value) return;
	loading.value = true;
	loaded.value = true;
	expanded.value = open;
	error.value = false;
	try {
		const response = await misskeyApi('notes/replies-thread', {
			noteId: props.note.id,
			// Restore a deep reply in one bounded request. Keep the usual page size afterwards.
			limit: props.resumeReplyId && cursor == null ? 100 : 20,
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
	margin-inline-start: calc(var(--inset, 16px) + 44px);
	min-height: 44px;
	padding: 6px 4px 10px;
	font-size: 0.9em;
	color: var(--MI_THEME-accent);
}

.replies {
	margin: 0 var(--inset, 16px) 12px calc(var(--inset, 16px) + 48px);
	border-radius: 10px;
	background: var(--MI_THEME-bg);

	@container (max-width: 400px) {
		margin-inline-start: 34px;
	}
}
</style>
