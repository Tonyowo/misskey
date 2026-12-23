<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="feed.bar">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="goBack"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ i18n.ts._communityViewing.detail }}</strong>
			<button v-if="post?.visible" class="_button" :aria-label="i18n.ts.share" @click="shareNote(noteId)"><i class="ti ti-share" aria-hidden="true"></i></button>
		</div>
	</template>
	<div :class="feed.feed">
		<Transition :name="prefer.s.animation ? 'fade' : ''" mode="out-in">
			<div v-if="note" ref="detail" :data-detail-id="note.id">
				<MkInfo v-if="resume?.commentId" class="_margin">
					<MkA class="_link" :to="'/notes/' + resume.commentId">{{ i18n.ts._communityContent.findComment }}</MkA>
				</MkInfo>
				<div class="_gaps_s">
					<MkRemoteCaution v-if="original && original.user.host != null && !original.deletedAt && !original.isHidden" post :limited="original.canFederate" :href="original.url ?? original.uri"/>
					<MkNoteDetailed ref="post" :key="note.id" v-model:note="note" standalone :visitorPage="!$i" :initialTab="initialTab" :commentId="targetId" :resumeReplyId="discussionReply ?? (resume?.commentId !== targetId ? resume?.commentId : undefined)"/>
				</div>
				<div v-if="clips && clips.length > 0" class="_margin">
					<div style="font-weight: bold; padding: 12px;">{{ i18n.ts.clip }}</div>
					<div class="_gaps">
						<MkClipPreview v-for="item in clips" :key="item.id" :clip="item"/>
					</div>
				</div>
			</div>
			<MkResult v-else-if="error?.code === 'NO_SUCH_NOTE'" type="notFound" :text="i18n.ts._communityViewing.unavailable">
				<div class="_buttonsCenter">
					<MkButton v-if="targetId" type="routerLink" rounded :to="'/notes/' + targetId">{{ i18n.ts._communityContent.viewComment }}</MkButton>
					<MkButton v-if="!$i && isAvailableBasicTimeline('local')" type="routerLink" primary rounded to="/timeline">{{ i18n.ts._communityViewing.browse }}</MkButton>
					<MkButton v-else type="routerLink" primary rounded to="/explore">{{ i18n.ts.explore }}</MkButton>
					<MkButton v-if="canGoBack" rounded @click="goBack">{{ i18n.ts.goBack }}</MkButton>
				</div>
			</MkResult>
			<MkError v-else-if="error" @retry="fetchNote()"/>
			<MkLoading v-else/>
		</Transition>
	</div>
	<template #footer>
		<div v-if="post?.visible && !post.archived" :class="$style.composer">
			<MkAvatar v-if="$i" :user="$i" :class="$style.avatar" :link="false"/>
			<button class="_button _nowrap" :class="$style.placeholder" @click="post.reply()">{{ i18n.ts._community.writeComment }}</button>
			<button class="_button" :aria-label="i18n.ts.emoji" @click="post.reply('emoji')"><i class="ti ti-mood-smile" aria-hidden="true"></i></button>
			<button class="_button" :aria-label="i18n.ts._community.comment" @click="post.reply()"><i class="ti ti-send" aria-hidden="true"></i></button>
		</div>
	</template>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { recordVisit } from '@/utility/community-pulse.js';
import { computed, inject, watchEffect, useTemplateRef, watch, ref, onActivated, onDeactivated, onBeforeUnmount } from 'vue';
import type { Ref } from 'vue';
import * as Misskey from 'misskey-js';
import { host } from '@@/js/config.js';
import { getScrollContainer } from '@@/js/scroll.js';
import feed from './community-feed.module.scss';
import { shareNote } from '@/utility/share-url.js';
import { mainRouter, useRouter } from '@/router.js';
import { takeNoteReturn } from '@/utility/note-return.js';
import { toast } from '@/os.js';
import MkInfo from '@/components/MkInfo.vue';
import MkNoteDetailed from '@/components/MkNoteDetailed.vue';
import MkRemoteCaution from '@/components/MkRemoteCaution.vue';
import { isAvailableBasicTimeline } from '@/timelines.js';
import MkButton from '@/components/MkButton.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import { visibleModals } from '@/utility/feedback.js';
import { globalEvents } from '@/events.js';
import { i18n } from '@/i18n.js';
import { dateString } from '@/filters/date.js';
import MkClipPreview from '@/components/MkClipPreview.vue';
import { prefer } from '@/preferences.js';
import { pleaseLogin } from '@/utility/please-login.js';
import { canRemember, localHistory } from '@/utility/community-history.js';
import { getAppearNote } from '@/utility/get-appear-note.js';
import { serverContext, assertServerContext } from '@/server-context.js';
import { $i } from '@/i.js';

// contextは非ログイン状態の情報しかないためログイン時は利用できない
const CTX_NOTE = !$i && assertServerContext(serverContext, 'note') ? serverContext.note : null;

const props = defineProps<{
	noteId: string;
	initialTab?: string;
	commentId?: string;
	discussionId?: string;
}>();

const note = ref<null | Misskey.entities.Note>(CTX_NOTE);
const original = computed(() => note.value && (getAppearNote(note.value) ?? note.value));
const detail = useTemplateRef('detail');
const resume = ref($i && !props.discussionId ? takeNoteReturn($i.id, props.noteId) : null);
const targetId = computed(() => {
	const id = resume.value?.threadId ?? resume.value?.commentId ?? props.commentId;
	return id && /^[a-z0-9_-]{1,64}$/i.test(id) && id !== props.noteId ? id : undefined;
});
watch(() => props.noteId, () => { resume.value = null; });
let resumed = false;
watch(detail, (root, _, onCleanup) => {
	const position = resume.value;
	if (resumed || !position || !root || !mountedPage.value) return;
	resumed = true;
	const labels = { reply: i18n.ts._community.comment, like: i18n.ts._community.like, reaction: i18n.ts.reaction, renote: i18n.ts.renote, favorite: i18n.ts._community.savePrivate };
	toast(position.action ? i18n.tsx._communityContent.resumeAction({ action: labels[position.action] }) : i18n.ts._communityContent.resumeNote);
	const selector = position.commentId ? `[data-comment-id="${position.commentId}"]` : '[data-note-body]';
	const top = position.top;
	if (top == null) return;

	// Replies load separately. Stop waiting as soon as the reader moves on.
	const observer = new MutationObserver(restore);
	const timer = window.setTimeout(stop, 4000);

	function stop() {
		observer.disconnect();
		window.clearTimeout(timer);
		root?.removeEventListener('pointerdown', stop);
		root?.removeEventListener('wheel', stop);
		root?.removeEventListener('keydown', stop);
	}

	function restore() {
		const target = root?.querySelector<HTMLElement>(selector);
		if (!target || !target.offsetWidth || !mountedPage.value || resume.value !== position) return;
		stop();
		const container = getScrollContainer(target) ?? window.document.documentElement;
		container.scrollTop += target.getBoundingClientRect().top - (top ?? 0);
	}

	root.addEventListener('pointerdown', stop);
	root.addEventListener('wheel', stop);
	root.addEventListener('keydown', stop);
	observer.observe(root, { childList: true, subtree: true });
	onCleanup(stop);
	restore();
}, { flush: 'post' });

const clips = ref<Misskey.entities.Clip[]>();
const initialTab = computed<'reactions' | 'replies' | 'renotes' | undefined>(() => {
	if (['reactions', 'replies', 'renotes'].includes(props.initialTab ?? '')) {
		return props.initialTab as 'reactions' | 'replies' | 'renotes';
	}
	return undefined;
});
const error = ref();
const canGoBack = ref(false);

const router = useRouter();
const post = useTemplateRef('post');
const context = inject<Ref<{ userId: string; tags: string[] } | null> | null>('readingContext', null);
const mountedPage = ref(true);
const discussionReply = computed(() => props.discussionId && /^[a-z0-9_-]{1,64}$/i.test(props.discussionId) && props.discussionId !== targetId.value ? props.discussionId : undefined);

// Opening a folded episode or an unavailable reply must not advance the reading position.
watchEffect(onCleanup => {
	const root = detail.value;
	const noteId = props.noteId;
	const commentId = discussionReply.value ?? targetId.value;
	if (!$i || !mountedPage.value || root?.dataset.detailId !== noteId || !targetId.value || !commentId || !props.commentId || resume.value) return;
	let visible = false;
	const observer = new IntersectionObserver(entries => {
		visible = entries.at(-1)?.isIntersecting ?? false;
		acknowledgeReply();
	});

	function acknowledgeReply() {
		if (!commentId || !visible || window.document.hidden || visibleModals.value) return;
		visible = false;
		observer.disconnect();
		void misskeyApi('notes/visit-discussion', { noteId, commentId }).then(() => {
			globalEvents.emit('discussionRead', noteId, commentId);
		}).catch(() => {});
	}

	const stop = watch(visibleModals, acknowledgeReply);
	window.document.addEventListener('visibilitychange', acknowledgeReply);
	const changes = new MutationObserver(findReply);

	function findReply() {
		const target = root?.querySelector(`[data-comment-body="${commentId}"]`);
		if (!target) return;
		changes.disconnect();
		target.scrollIntoView({ block: 'center' });
		observer.observe(target);
	}

	changes.observe(root, { childList: true, subtree: true });
	findReply();
	onCleanup(() => {
		stop();
		window.document.removeEventListener('visibilitychange', acknowledgeReply);
		changes.disconnect();
		observer.disconnect();
	});
}, { flush: 'post' });
onActivated(() => { mountedPage.value = true; });
onDeactivated(() => { mountedPage.value = false; });
watchEffect(onCleanup => {
	if (!context || router !== mainRouter || !mountedPage.value || !post.value?.visible || !original.value) return;
	const { userId, tags, cw, visibility, user } = original.value;
	const current = { userId, tags: post.value.readable && !user.host && visibility === 'public' && cw == null ? tags ?? [] : [] };
	context.value = current;
	onCleanup(() => {
		if (context.value === current) context.value = null;
	});
});

watchEffect(cleanup => {
	if (!$i || !mountedPage.value || !post.value?.readable || router !== mainRouter || typeof IntersectionObserver === 'undefined') return;
	const target = detail.value?.querySelector('[data-reading-body]');
	if (!target) return;
	let timer: number | undefined;
	let visible = false;

	function measure() {
		window.clearTimeout(timer);
		if (visible && !window.document.hidden) timer = window.setTimeout(() => recordVisit(true), 1500);
	}

	const observer = new IntersectionObserver(entries => {
		visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio > 0);
		measure();
	});
	observer.observe(target);
	window.document.addEventListener('visibilitychange', measure);
	cleanup(() => {
		window.clearTimeout(timer);
		observer.disconnect();
		window.document.removeEventListener('visibilitychange', measure);
	});
}, { flush: 'post' });

function goBack() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace('/');
}

let pendingNote: AbortController | undefined;
onBeforeUnmount(() => {
	mountedPage.value = false;
	pendingNote?.abort();
	pendingNote = undefined;
});

function fetchNote() {
	pendingNote?.abort();
	pendingNote = undefined;
	error.value = null;
	canGoBack.value = router === mainRouter && window.history.state?.fromApp === true;
	note.value = null;
	clips.value = undefined;

	if (CTX_NOTE && CTX_NOTE.id === props.noteId) {
		note.value = CTX_NOTE;
		return;
	}

	const noteId = props.noteId;
	const controller = new AbortController();
	pendingNote = controller;
	const timeout = window.setTimeout(() => controller.abort(), 20000);
	misskeyApi('notes/show', { noteId }, undefined, controller.signal).then(async res => {
		if (pendingNote !== controller || noteId !== props.noteId) return;
		// Notification links identify the direct parent. Resolve longer conversations
		// only when opened, and only through the viewer's visible ancestor chain.
		const selected = targetId.value;
		if ($i && selected && res.replyId && !props.discussionId && !resume.value) {
			const ancestors = await misskeyApi('notes/conversation', { noteId, limit: 100 }, undefined, controller.signal).catch(() => []);
			if (pendingNote !== controller || noteId !== props.noteId) return;
			const root = ancestors.at(-1);
			const thread = ancestors.at(-2) ?? res;
			if (mountedPage.value && root && !root.replyId && !root.isHidden && thread.replyId === root.id && !thread.isHidden && selected === targetId.value) {
				router.replace('/notes/:noteId/:initialTab?', {
					params: { noteId: root.id, initialTab: 'replies' },
					query: { comment: thread.id, discussion: selected },
				});
				return;
			}
		}
		if (mountedPage.value && $i && canRemember(res)) {
			try {
				localHistory($i.id, 'views').add(res.id);
			} catch {
				// Storage may be blocked. Reading the post must still work.
			}
		}
		note.value = res;
		const appearNote = getAppearNote(res) ?? res;
		// 古いノートは被クリップ数をカウントしていないので、2023-10-01以前のものは強制的にnotes/clipsを叩く
		if ((appearNote.clippedCount ?? 0) > 0 || new Date(appearNote.createdAt).getTime() < new Date('2023-10-01').getTime()) {
			misskeyApi('notes/clips', {
				noteId: appearNote.id,
			}).then((_clips) => {
				if (noteId === props.noteId) clips.value = _clips;
			});
		}
	}).catch(err => {
		if (pendingNote !== controller || noteId !== props.noteId) return;
		if (['fbcc002d-37d9-4944-a6b0-d9e29f2d33ab', '145f88d2-b03d-4087-8143-a78928883c4b'].includes(err?.id)) {
			pleaseLogin({
				path: '/',
				message: err.id === 'fbcc002d-37d9-4944-a6b0-d9e29f2d33ab' ? i18n.ts.thisContentsAreMarkedAsSigninRequiredByAuthor : undefined,
				openOnRemote: {
					type: 'lookup',
					url: `https://${host}/notes/${props.noteId}`,
				},
			});
		}
		error.value = err ?? new Error();
	}).finally(() => {
		window.clearTimeout(timeout);
		if (pendingNote === controller) pendingNote = undefined;
	});
}

watch(() => props.noteId, fetchNote, {
	immediate: true,
});

definePage(() => ({
	title: i18n.ts.note,
	...note.value ? {
		subtitle: dateString(note.value.createdAt),
		avatar: note.value.user,
		path: `/notes/${note.value.id}`,
		share: {
			title: i18n.tsx.noteOf({ user: note.value.user.name ?? note.value.user.username }),
			text: note.value.tags?.some(tag => /_ep[1-9][0-9]{0,3}$/.test(tag)) ? i18n.ts._portfolio.spoiler : note.value.cw ?? note.value.text,
		},
	} : {},
}));
</script>

<style lang="scss" module>
.fade-enter-active,
.fade-leave-active {
	transition: opacity 0.125s ease;
}
.fade-enter-from,
.fade-leave-to {
	opacity: 0;
}

.composer {
	display: flex;
	align-items: center;
	box-sizing: border-box;
	max-width: var(--home-width, 740px);
	margin-inline: auto;
	padding: 12px 12px calc(12px + env(safe-area-inset-bottom, 0px)) 22px;
	border-top: 1px solid var(--MI_THEME-divider);

	button { min-width: 44px; min-height: 44px; font-size: 19px; }
	.avatar { flex: none; width: 34px; height: 34px; margin-inline-end: 12px; }
	.placeholder {
		flex: 1;
		text-align: start;
		padding-inline: 16px;
		border-radius: 24px;
		background: var(--MI_THEME-bg);
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		font-size: 1rem;
	}

	@media (max-width: 600px) {
		padding: 7px 5px calc(7px + env(safe-area-inset-bottom, 0px)) 16px;
		.placeholder { min-height: 38px; }
	}

	background: var(--MI_THEME-panel);
}
</style>
