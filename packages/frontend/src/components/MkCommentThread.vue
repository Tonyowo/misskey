<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="thread" :class="$style.thread" :data-comment-thread="note.id">
	<MkNote v-if="!authorOnly" :data-comment-id="note.id" :note="note" :postAuthorId="postAuthorId" compact>
		<template #replyPreview>
			<MkNote
				v-if="showPreview"
				:note="replies[0]" :postAuthorId="postAuthorId" compact replyPreview
				@expandReply="toggleReplies"
			/>
		</template>
	</MkNote>
	<button v-if="!authorOnly && canExpand" class="_button" :class="$style.loadReplies" :aria-expanded="expanded" @click="toggleReplies">
		<i aria-hidden="true" class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'"></i>
		{{ expanded ? i18n.ts._community.collapseReplies : i18n.tsx._community.expandReplies({ count: replyCount }) }}
	</button>
	<div v-if="loaded && !showPreview" v-show="expanded && (authorOnly || canExpand)" :class="{ [$style.replies]: !authorOnly }">
		<MkNote
			v-for="reply in orderComments(visibleReplies, authorOnly && !!popular)" :key="reply.id"
			:class="{ [$style.selected]: reply.id === (focusId ?? resumeReplyId) }" :data-comment-id="reply.id"
			:note="reply" :postAuthorId="postAuthorId" :showReplyTarget="reply.replyId !== note.id"
			:returnToChild="reply.id === trail.at(-1)?.parent" compact
			@locateParent="locateParent($event, reply.id)" @returnToReply="returnToReply"
		/>
		<MkInfo v-if="missingTarget" :warn="!hasMore && !truncated">
			<span v-if="!hasMore && !truncated">{{ i18n.ts._communityContent.replyMissing }} </span>
			<MkA class="_link" :to="'/notes/' + resumeReplyId">{{ i18n.ts._communityContent.findComment }}</MkA>
		</MkInfo>
		<MkInfo v-if="truncated" warn>{{ i18n.ts._community.threadLimit }}</MkInfo>
		<MkError v-if="error" @retry="loadReplies()"/>
		<MkLoading v-else-if="loading"/>
		<MkButton v-else-if="hasMore" @click="loadReplies()">{{ i18n.ts._community.olderReplies }}</MkButton>
		<MkResult v-else-if="visibleReplies.length === 0 && !missingTarget" type="empty" :text="authorOnly ? i18n.ts._community.noAuthorComments : undefined"/>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue';
import type { entities } from 'misskey-js';
import { orderComments, otherComments } from '@/utility/community-content.js';
import MkNote from '@/components/MkNote.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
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
const thread = useTemplateRef('thread');
const router = useRouter();
const focusId = ref<string>();
const trail = ref<{ parent: string; child: string }[]>([]);

function focusReply(id: string) {
	const target = thread.value?.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(id)}"]`);
	if (!target) return false;
	focusId.value = id;
	void nextTick(() => {
		target.focus({ preventScroll: true });
		target.scrollIntoView({ block: 'center', behavior: 'instant' });
	});
	return true;
}

function locateParent(parent: string, child: string) {
	if (focusReply(parent)) trail.value.push({ parent, child });
	else router.push('/notes/:noteId/:initialTab?', { params: { noteId: parent } });
}

function returnToReply() {
	const step = trail.value.pop();
	if (step) focusReply(step.child);
}

const expanded = ref(false);
const replies = ref<entities.Note[]>([]);
const visibleReplies = computed(() => otherComments(replies.value, props.excludedId));
// The server count is for direct replies only. Once loaded, use the visible thread.
const complete = computed(() => loaded.value && !loading.value && !error.value && !hasMore.value && !truncated.value);
const replyCount = computed(() => complete.value ? visibleReplies.value.length : Math.max(props.note.repliesCount, visibleReplies.value.length));
const missingTarget = computed(() => !props.authorOnly && props.resumeReplyId && loaded.value && !loading.value && !error.value && !visibleReplies.value.some(item => item.id === props.resumeReplyId));
const canExpand = computed(() => !!missingTarget.value || replyCount.value > 0 || (loaded.value && !complete.value));
const showPreview = computed(() => !expanded.value && complete.value && props.preview && replies.value.length === 1 && replies.value[0].replyId === props.note.id);
const loaded = ref(false);
const loading = ref(false);
const hasMore = ref(true);
const truncated = ref(false);
const error = ref(false);
const threadNoteIds = new Set([props.note.id]);
const deleted = new Set<string>();
let cursor: string | undefined;
let reloadPending = false;

onMounted(() => {
	if (props.authorOnly || props.resumeReplyId) void loadReplies();
	else if (props.preview && props.note.repliesCount === 1) void loadReplies(false);
});

function toggleReplies() {
	trail.value = [];
	focusId.value = undefined;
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
	if (loading.value) deleted.add(id);
	if (focusId.value === id) focusId.value = undefined;
	trail.value = trail.value.filter(step => step.parent !== id && step.child !== id);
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
		// Sort top-level comments independently. Keep each conversation in reading order.
		const oldestFirst = props.authorOnly ? props.oldestFirst : !props.resumeReplyId;
		let response = await misskeyApi('notes/replies-thread', {
			noteId: props.note.id,
			// Restore a deep reply in one bounded request. Keep the usual page size afterwards.
			limit: props.resumeReplyId && cursor == null ? 100 : 20,
			authorOnly: props.authorOnly,
			oldestFirst,
			...(oldestFirst ? { sinceId: cursor } : { untilId: cursor }),
		});
		const target = props.resumeReplyId;
		if (target && !props.authorOnly && !cursor && response.hasMore && !response.items.some(item => item.id === target)) {
			// Jump directly to the visible page ending at an older reply. Do not scan
			// all intervening pages or bypass the server's thread visibility filter.
			const after = await misskeyApi('notes/replies-thread', {
				noteId: props.note.id, sinceId: target, oldestFirst: true, limit: 1,
			});
			const untilId = after.items[0]?.id;
			if (untilId) {
				const around = await misskeyApi('notes/replies-thread', { noteId: props.note.id, untilId, limit: 20 });
				if (around.items[0]?.id === target) response = around;
			}
		}
		for (const reply of response.items) threadNoteIds.add(reply.id);
		const existing = new Set(replies.value.map(item => item.id));
		const page = response.items.filter(item => !existing.has(item.id) && !deleted.has(item.id));
		if (!props.authorOnly && !oldestFirst) replies.value.unshift(...page.reverse());
		else replies.value.push(...page);
		cursor = response.nextCursor ?? undefined;
		hasMore.value = response.hasMore;
		truncated.value = response.truncated;
	} catch { error.value = true; } finally {
		loading.value = false;
		deleted.clear();
		if (reloadPending) void reloadReplies();
	}
}
</script>

<style module lang="scss">
.selected {
	background: var(--MI_THEME-accentedBg);
	box-shadow: inset 3px 0 var(--MI_THEME-accent);
}

.thread + .thread {
	border-top: 1px solid var(--MI_THEME-divider);
}

.loadReplies {
	display: flex;
	align-items: center;
	gap: 5px;
	margin-inline-start: calc(var(--inset, 16px) + 48px);
	min-height: 44px;
	padding: 4px 0 8px;
	font-size: 0.9em;
	color: var(--MI_THEME-accent);
}

.replies {
	margin: 0 var(--inset, 16px) 12px calc(var(--inset, 16px) + 48px);
	border-radius: 10px;
	background: var(--MI_THEME-bg);

	> * + * {
		border-top: 1px solid var(--MI_THEME-divider);
	}

	@container (max-width: 400px) {
		margin-inline-start: calc(var(--inset, 16px) + 12px);
	}
}
</style>
