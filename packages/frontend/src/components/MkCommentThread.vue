<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="thread" :class="$style.thread" :data-comment-thread="note.id">
	<button v-if="tracking" ref="back" type="button" class="_button" :class="[$style.loadReplies, $style.back]" @click="leaveConversation">
		<i class="ti ti-arrow-left" aria-hidden="true"></i>{{ i18n.ts._messageCenter.returnToReply }}
	</button>
	<MkNote v-if="!authorOnly" :data-comment-id="note.id" :returnToChild="note.id === trail.at(-1)?.parent" :note="note" :postAuthorId="postAuthorId" compact @returnToReply="returnToReply">
		<template #replyPreview>
			<MkNote
				v-if="previewReply"
				:note="previewReply" :previewReplyLabel="replyLabel" :postAuthorId="postAuthorId" compact replyPreview
				@expandReply="toggleReplies"
			/>
		</template>
	</MkNote>
	<div v-if="loaded && !previewReply" v-show="expanded && (authorOnly || canExpand)" ref="replyList" :class="{ [$style.replies]: !authorOnly && expanded }">
		<div
			v-for="head in displayed" :key="head.id"
			:class="$style.branch"
		>
			<MkNote
				:class="{ [$style.selected]: head.id === selectedId }" :data-comment-id="head.id"
				:note="head" :postAuthorId="postAuthorId" :showReplyTarget="head.replyId !== note.id || (!authorOnly && note.userId === postAuthorId)"
				:trackConversation="!authorOnly && !tracking && head.replyId !== note.id"
				:returnToChild="head.id === trail.at(-1)?.parent" compact
				@track="track(head.id)" @locateParent="locateParent($event, head.id)" @returnToReply="returnToReply"
			/>
		</div>
		<template v-if="tracking">
			<MkInfo v-if="pathTruncated" warn>{{ i18n.ts._community.threadLimit }}</MkInfo>
			<MkError v-if="pathError" @retry="loadPath()"/>
			<MkLoading v-else-if="pathLoading"/>
			<MkButton v-else-if="pathCursor" @click="loadPath()">{{ i18n.ts.showMore }}</MkButton>
			<MkInfo v-else-if="!pathItems.length" warn>{{ i18n.ts._communityContent.replyMissing }}</MkInfo>
		</template>
		<template v-else>
			<MkInfo v-if="missingTarget" :warn="!hasMore && !truncated">
				<span v-if="!hasMore && !truncated">{{ i18n.ts._communityContent.replyMissing }} </span>
				<MkA class="_link" :to="'/notes/' + resumeReplyId">{{ i18n.ts._communityContent.findComment }}</MkA>
			</MkInfo>
			<MkInfo v-if="truncated" warn>{{ i18n.ts._community.threadLimit }}</MkInfo>
			<MkError v-if="error" @retry="loadReplies()"/>
			<MkLoading v-else-if="loading"/>
			<MkButton v-else-if="hasMore && !folded" @click="loadReplies()">{{ i18n.ts._community.olderReplies }}</MkButton>
			<MkResult v-else-if="visibleReplies.length === 0 && !missingTarget" type="empty" :text="authorOnly ? i18n.ts._community.noAuthorComments : undefined"/>
		</template>
	</div>
	<div v-if="!authorOnly && canExpand && !tracking" :class="$style.threadActions">
		<button v-if="expanded && folded" type="button" class="_button" :class="$style.loadReplies" @click="showRemaining">
			<i class="ti ti-chevron-down" aria-hidden="true"></i>{{ i18n.tsx._community.expandReplies({ count: branches.length - branchLimit }) }}
		</button>
		<button
			ref="toggle" type="button" class="_button" :class="$style.loadReplies"
			:aria-expanded="expanded" @click="toggleReplies($event.detail === 0)" @keydown.enter.stop.prevent="!$event.repeat && toggleReplies(true)"
		>
			<i aria-hidden="true" class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'"></i>
			<span>{{ expanded ? i18n.ts._community.collapseReplies : replyLabel }}</span>
		</button>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import type { entities } from 'misskey-js';
import { orderComments, otherComments } from '@/utility/community-content.js';
import { getScrollContainer } from '@@/js/scroll.js';
import { conversationPath } from '@/utility/comment-branches.js';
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
const toggle = useTemplateRef('toggle');
const replyList = useTemplateRef('replyList');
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
	const step = trail.value.at(-1);
	if (!step) return;
	if (focusReply(step.child)) trail.value.pop();
}

const expanded = ref(false);
const replies = ref<entities.Note[]>([]);
const visibleReplies = computed(() => otherComments(replies.value, props.excludedId));
const orderedReplies = computed(() => orderComments(visibleReplies.value, props.authorOnly && !!props.popular));
const selectedId = computed(() => focusId.value ?? props.resumeReplyId);
const tracking = ref<string>();
const back = useTemplateRef('back');
const revealAll = ref(Boolean(props.resumeReplyId));

// Keep conversation pagination independent of the thread page and its sort direction.
const pathItems = ref<entities.Note[]>([]);
const pathCursor = ref<string>();
const pathLoading = ref(false);
const pathError = ref(false);
const pathTruncated = ref(false);
let request: AbortController | undefined;
let originTop = 0;

function stopPath() {
	request?.abort();
	request = undefined;
	tracking.value = undefined;
	pathItems.value = [];
	pathCursor.value = undefined;
	pathLoading.value = false;
	pathError.value = false;
	pathTruncated.value = false;
	if (!loading.value) deleted.clear();
}

let stopRestore: (() => void) | undefined;
onBeforeUnmount(() => {
	stopRestore?.();
	stopPath();
});

async function loadPath() {
	const id = tracking.value;
	if (!id || pathLoading.value) return;
	const controller = new AbortController();
	request = controller;
	pathLoading.value = true;
	pathError.value = false;
	try {
		const page = await misskeyApi('notes/replies-thread', {
			noteId: props.note.id, conversationId: id, oldestFirst: true, sinceId: pathCursor.value, limit: 100,
		}, undefined, controller.signal);
		if (controller.signal.aborted) return;
		if (page.hasMore && (!page.nextCursor || page.nextCursor === pathCursor.value)) throw new Error('Invalid conversation cursor');
		const known = new Set(pathItems.value.map(item => item.id));
		pathItems.value.push(...page.items.filter(item => !known.has(item.id) && !deleted.has(item.id)));
		pathCursor.value = page.hasMore ? page.nextCursor ?? undefined : undefined;
		pathTruncated.value = page.truncated;
		await nextTick();
		if (!controller.signal.aborted && !known.size && pathItems.value.length > 8) focusReply(id);
	} catch {
		if (!controller.signal.aborted) pathError.value = true;
	} finally {
		if (!controller.signal.aborted) {
			pathLoading.value = false;
			if (!loading.value) deleted.clear();
		}
	}
}

async function track(id: string) {
	stopRestore?.();
	originTop = thread.value?.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(id)}"]`)?.getBoundingClientRect().top ?? 0;
	tracking.value = id;
	trail.value = [];
	focusId.value = id;
	void loadPath();
	await nextTick();
	back.value?.focus({ preventScroll: true });
	thread.value?.scrollIntoView({ block: 'start', behavior: 'instant' });
}

async function leaveConversation() {
	const id = tracking.value;
	stopPath();
	trail.value = [];
	focusId.value = id;
	await nextTick();
	if (!id || tracking.value) return;
	const target = thread.value?.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(id)}"]`);
	if (!target) return;
	const container = getScrollContainer(target) ?? window.document.documentElement;
	target.focus({ preventScroll: true });
	// Re-mounted replies can swap their estimated heights for measured ones over
	// several frames. Stop anchoring immediately on any new navigation gesture.
	const restore = () => {
		const delta = target.getBoundingClientRect().top - originTop;
		if (target.isConnected && Math.abs(delta) >= 1) container.scrollBy({ top: delta, behavior: 'instant' });
	};
	const observer = new ResizeObserver(restore);
	const events = ['wheel', 'pointerdown', 'touchstart', 'keydown'];
	const stop = () => {
		observer.disconnect();
		for (const event of events) window.removeEventListener(event, stop, true);
		window.clearTimeout(timer);
		stopRestore = undefined;
	};
	const timer = window.setTimeout(stop, 1500);
	stopRestore = stop;
	for (const event of events) window.addEventListener(event, stop, { capture: true, passive: true });
	if (replyList.value) observer.observe(replyList.value);
	restore();
}

async function showRemaining() {
	revealAll.value = true;
	await nextTick();
	replyList.value?.querySelectorAll<HTMLElement>('[data-comment-id]')[branchLimit]?.focus();
}

const branchLimit = 3;
const branches = computed(() => tracking.value ? conversationPath(pathItems.value, tracking.value) : orderedReplies.value);
const folded = computed(() => !props.authorOnly && !tracking.value && !revealAll.value && branches.value.length > branchLimit);
const displayed = computed(() => folded.value ? branches.value.slice(0, branchLimit) : branches.value);

// The server count is for direct replies only. Once loaded, use the visible thread.
const complete = computed(() => loaded.value && !loading.value && !error.value && !hasMore.value && !truncated.value);
const replyCount = computed(() => complete.value ? visibleReplies.value.length : Math.max(props.note.repliesCount, visibleReplies.value.length));
const replyLabel = computed(() => i18n.tsx._community.expandReplies({
	count: loaded.value && !complete.value && visibleReplies.value.length ? replyCount.value + '+' : replyCount.value,
}));
const missingTarget = computed(() => !props.authorOnly && props.resumeReplyId && loaded.value && !loading.value && !error.value && !visibleReplies.value.some(item => item.id === props.resumeReplyId));
const canExpand = computed(() => !!missingTarget.value || replyCount.value > 0 || (loaded.value && !complete.value));
const canPreview = computed(() => props.preview && !props.authorOnly && !props.resumeReplyId &&
	props.note.cw == null && !props.note.isHidden && !props.note.hasReplyVisibleContent);
const previewReply = computed(() => !expanded.value && canPreview.value && !error.value
	? visibleReplies.value.find(reply => reply.replyId === props.note.id)
	: undefined);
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
	else if (canPreview.value && props.note.repliesCount > 0) void loadReplies(false);
});

async function toggleReplies(keyboard = false) {
	trail.value = [];
	focusId.value = undefined;
	if (expanded.value) {
		tracking.value = undefined;
		revealAll.value = Boolean(props.resumeReplyId);
		expanded.value = false;
		await nextTick();
		// Collapsing a long thread moves its toggle above the viewport.
		toggle.value?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
		return;
	}

	const fromPreview = previewReply.value;
	if (error.value || !loaded.value) await loadReplies();
	else expanded.value = true;
	await nextTick();
	if (keyboard && (fromPreview || folded.value || toggle.value?.matches(':focus'))) {
		replyList.value?.querySelector<HTMLElement>('[data-comment-id]')?.focus();
	}
}

// The preview and full reply share this cache across expand/collapse.
useGlobalEvent('noteUpdated', updated => {
	const index = replies.value.findIndex(reply => reply.id === updated.id);
	if (index !== -1) replies.value[index] = updated;
	const tracked = pathItems.value.findIndex(reply => reply.id === updated.id);
	if (tracked !== -1) pathItems.value[tracked] = updated;
});

useGlobalEvent('noteDeleted', id => {
	if (loading.value || pathLoading.value) deleted.add(id);
	if (tracking.value === id) stopPath();
	else if (tracking.value) pathItems.value = pathItems.value.filter(item => item.id !== id);
	if (focusId.value === id) focusId.value = undefined;
	trail.value = trail.value.filter(step => step.parent !== id && step.child !== id);
	const index = replies.value.findIndex(reply => reply.id === id);
	if (index !== -1) replies.value.splice(index, 1);
});

useGlobalEvent('notePosted', posted => {
	if (tracking.value && pathItems.value.some(reply => reply.id === posted.replyId)) {
		if (!pathItems.value.some(reply => reply.id === posted.id)) pathItems.value.push(posted);
		threadNoteIds.add(posted.id);
		if (!hasMore.value && !replies.value.some(reply => reply.id === posted.id)) replies.value.push(posted);
		return;
	}
	if (posted.replyId == null || (!threadNoteIds.has(posted.replyId) && !(props.authorOnly && posted.userId === props.postAuthorId))) return;
	stopPath();
	revealAll.value = true;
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
		if (!pathLoading.value) deleted.clear();
		if (reloadPending) void reloadReplies();
	}
}
</script>

<style module lang="scss">
.selected {
	border-radius: 12px;
	background: color-mix(in srgb, var(--MI_THEME-accent) 7%, transparent);
}

.thread {
	scroll-margin-block-start: 64px;
	--thread-line: color-mix(in srgb, var(--MI_THEME-fg) 18%, transparent);
	--thread-axis: calc(var(--inset, 16px) + 17px);
	--reply-indent: 42px;

	@container (max-width: 420px) {
		--reply-indent: 32px;
	}

	@container (max-width: 340px) {
		--reply-indent: 28px;
		--thread-axis: calc(var(--inset, 16px) + 13px);
		--comment-avatar: 28px;
		--comment-gap: 8px;
	}
}

.thread + .thread {
	border-top: 1px solid var(--MI_THEME-divider);
}

.loadReplies {
	display: flex;
	align-items: center;
	gap: 5px;
	margin-inline-start: calc(var(--inset, 16px) + var(--reply-indent));
	min-height: 44px;
	padding: 0 0 4px;
	scroll-margin-block: 72px 100px;
	font-weight: 500;
	&:hover span { text-decoration: underline; }
	font-size: 0.9em;
	color: var(--MI_THEME-accent);
}

.back {
	position: sticky;
	top: var(--MI-stickyTop, 0px);
	z-index: 2;
	background: var(--MI_THEME-panel);
	width: 100%;
	box-sizing: border-box;
	border-bottom: 1px solid var(--MI_THEME-divider);
	padding: 0 var(--inset, 16px);
	margin-inline-start: 0;
}

.threadActions {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	margin-inline: calc(var(--inset, 16px) + var(--comment-avatar, 36px) + var(--comment-gap, 12px)) var(--inset, 16px);
	gap: 0 16px;

	> .loadReplies { margin-inline-start: 0; }
	> .loadReplies + .loadReplies {
		margin-inline-start: auto;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	}
}

.replies {
	--comment-padding: 10px;
	--comment-avatar: 28px;
	--comment-gap: 10px;

	@container (max-width: 340px) {
		--comment-gap: 6px;
		--comment-avatar: 24px;
	}
	--elbow: calc(var(--inset, 16px) + var(--reply-indent) - var(--thread-axis));
	margin-inline: var(--thread-axis) calc(var(--inset, 16px) - 10px);

	> .branch {
		position: relative;
		padding-inline-start: calc(var(--elbow) - 10px);
	}
}

.replies > .branch:has(> [data-comment-id] > article):has(+ .branch > [data-comment-id] > article)::after {
	content: '';
	position: absolute;
	pointer-events: none;
	inset-inline-start: calc(var(--elbow) + var(--comment-avatar) / 2 - .75px);
	inset-block: calc(19px + var(--comment-avatar)) -1px;
	inline-size: 1.5px;
	border-radius: 1px;
	background: var(--thread-line);
}
</style>
