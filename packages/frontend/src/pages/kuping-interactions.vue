<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.actions">
	<button class="_button" :disabled="busy || item.user.id === $i?.id" :aria-label="kp.likeReview" :aria-pressed="liked" @click="toggleLike">
		<i class="ti" :class="liked ? 'ti-heart-filled' : 'ti-heart'" aria-hidden="true"></i> {{ likes || kp.likeReview }}
	</button>
	<button class="_button" :aria-label="kp.replyReview" :aria-expanded="open" @click="toggle">
		<i class="ti ti-message-circle" aria-hidden="true"></i> {{ open ? i18n.ts._community.collapseReplies : count ? i18n.tsx._community.expandReplies({ count }) : i18n.ts.reply }}
	</button>
	<button v-if="iAmModerator" class="_button" :disabled="busy" :aria-label="kp.removeAbuse" :title="kp.removeAbuse" @click="remove()"><i class="ti ti-trash" aria-hidden="true"></i></button>
</div>
<div v-if="open" :class="$style.thread">
	<form v-if="$i" @submit.prevent="send">
		<textarea ref="replyInput" v-model="text" :disabled="busy" :placeholder="kp.replyHint" :aria-label="kp.replyHint" rows="2"></textarea>
		<div :class="$style.actions">
			<label><input v-model="spoiler" type="checkbox" :disabled="busy || item.spoiler"/> {{ kp.spoiler }}</label>
			<small :class="{ [$style.over]: length > 500 }">{{ length }} / 500</small>
			<MkButton primary rounded type="submit" :disabled="busy || loading || !text.trim() || length > 500">{{ i18n.ts.reply }}</MkButton>
		</div>
	</form>
	<button v-else class="_button _link" @click="pleaseLogin()">{{ i18n.ts.login }}</button>
	<small v-if="replyId && !loading && !failed && !rows.some(row => row.id === replyId)">{{ i18n.ts.notFound }}</small>
	<div v-for="row in rows" :id="row.id" :key="row.id" :class="[$style.row, { [$style.focus]: row.id === replyId }]">
		<div :class="$style.actions">
			<MkAvatar :user="row.user" :class="$style.avatar"/>
			<MkUserName class="_nowrap" :user="row.user"/>
			<small><MkTime :time="row.createdAt" mode="post"/></small>
			<button v-if="$i && $i.id !== row.user.id" class="_button" :aria-label="i18n.ts.reportAbuse" @click="emit('report', row.user, row.id)"><i class="ti ti-flag" aria-hidden="true"></i></button>
			<button v-if="iAmModerator || $i?.id === row.user.id" class="_button" :disabled="busy || loading" :aria-label="i18n.ts.delete" @click="remove(row.id)"><i class="ti ti-trash" aria-hidden="true"></i></button>
		</div>
		<XSpoiler v-if="item.spoiler || row.spoiler" :body="row.body"/>
		<p v-else>{{ row.body }}</p>
	</div>
	<MkLoading v-if="loading"/>
	<MkError v-else-if="failed" @retry="load(true)"/>
	<button v-else-if="more" class="_button _link" @click="load(false)">{{ i18n.ts.showMore }}</button>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import XSpoiler from './kuping-spoiler.vue';
import MkButton from '@/components/MkButton.vue';
import { $i, iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { pleaseLogin } from '@/utility/please-login.js';
import * as os from '@/os.js';

const props = defineProps<{ item: entities.WorksRatingsResponse['reviews'][number]; workId: string; focused: boolean; replyId?: string }>();
const emit = defineEmits<{ reload: []; report: [entities.UserLite, string] }>();
const kp = i18n.ts._kuping;
const target = { workId: props.workId, reviewId: props.item.reviewId };
const liked = ref(props.item.liked);
const likes = ref(props.item.likes);
const count = ref(props.item.replies);
const open = ref(props.focused && (count.value > 0 || !!props.replyId));
const busy = ref(false);
const loading = ref(false);
const failed = ref(false);
const more = ref(false);
const rows = shallowRef<entities.WorksRepliesResponse>([]);
const spoiler = ref(props.item.spoiler);
const replyInput = ref<HTMLTextAreaElement>();
const text = ref('');
const length = computed(() => Array.from(text.value.trim()).length);
let pending: entities.WorksInteractRequest | undefined;

watch(() => props.item, item => {
	liked.value = item.liked;
	likes.value = item.likes;
	count.value = item.replies;
	if (item.spoiler) spoiler.value = true;
	if (open.value) void load(true);
});

async function act(request: entities.WorksInteractRequest) {
	if (busy.value) return false;
	busy.value = true;
	try {
		await misskeyApi('works/interact', request);
		return true;
	} catch (err) {
		os.alert({ type: 'error', text: err && typeof err === 'object' && 'code' in err && err.code === 'REVIEW_UNAVAILABLE' ? kp.reviewGone : i18n.ts.error });
		return false;
	} finally {
		busy.value = false;
	}
}

async function toggleLike() {
	if (!await pleaseLogin()) return;
	const wasLiked = liked.value;
	if (await act({ ...target, action: wasLiked ? 'unlike' : 'like' })) {
		if (liked.value === wasLiked) likes.value = Math.max(0, likes.value + (wasLiked ? -1 : 1));
		liked.value = !wasLiked;
	}
}

async function load(reset: boolean, locate = false) {
	if (loading.value) return;
	loading.value = true;
	if (reset) rows.value = [];
	try {
		const old = reset ? [] : rows.value;
		const page = await misskeyApi('works/replies', { ...target, replyId: props.replyId, offset: old.length });
		rows.value = [...old, ...page.filter(row => !old.some(prev => prev.id === row.id))];
		more.value = page.length === 20;
		if (!more.value) count.value = rows.value.length;
		failed.value = false;
		if (locate && props.replyId && rows.value.some(row => row.id === props.replyId)) {
			await nextTick();
			window.document.getElementById(props.replyId)?.scrollIntoView({ block: 'center' });
		}
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

async function toggle() {
	open.value = !open.value;
	if (open.value) {
		void load(true);
		await nextTick();
		if (!count.value) replyInput.value?.focus({ preventScroll: true });
		replyInput.value?.scrollIntoView({ block: 'nearest' });
	}
}

async function send() {
	const body = text.value.trim();
	if (busy.value || loading.value || !body || length.value > 500) return;
	if (pending?.body !== body || pending.spoiler !== spoiler.value) {
		pending = { ...target, action: 'reply', replyId: crypto.randomUUID(), body, spoiler: spoiler.value };
	}
	if (await act(pending)) {
		pending = undefined;
		text.value = '';
		spoiler.value = props.item.spoiler;
		count.value++;
		await load(true);
	}
}

async function remove(replyId?: string) {
	if ((await os.confirm({ type: 'warning', text: replyId ? kp.removeReply : kp.removeHint })).canceled) return;
	if (!await act({ ...target, action: replyId ? 'deleteReply' : 'moderate', replyId })) return;
	if (!replyId) return emit('reload');
	rows.value = rows.value.filter(row => row.id !== replyId);
	count.value--;
}

if (open.value) void load(true, true);
</script>

<style lang="scss" module>
.actions {
	display: flex;
	gap: 8px;
	align-items: center;
	flex-wrap: wrap;
	font-size: 13px;
	button { min-height: 36px; min-width: 32px; padding-inline: 6px; }
	button[aria-expanded=true] { color: var(--MI_THEME-accent); }
	button[aria-pressed=true] { color: var(--MI_THEME-love); }
	label { margin-right: auto; }
	input { accent-color: var(--MI_THEME-accent); }
}
.over { color: var(--MI_THEME-error) !important; }
.thread {
	@media (max-width: 480px) { margin-inline-start: -48px; }
	padding: 10px;
	background: var(--MI_THEME-bg);
	border-radius: 12px;
	textarea {
		width: 100%;
		box-sizing: border-box;
		padding: 10px;
		background: var(--MI_THEME-panel);
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 10px;
		scroll-margin-block: 80px 150px;
		resize: vertical;
		font: inherit;
		font-size: 16px;
		color: inherit;
	}
}
.focus { background: var(--MI_THEME-accentedBg); padding: 6px; border-radius: 8px; }
.avatar { width: 26px; height: 26px; flex: none; }
.row {
	margin-top: 10px;
	border-top: 1px solid var(--MI_THEME-divider);
	.actions { flex-wrap: nowrap; > :nth-child(2) { flex: 1; min-width: 0; } }
	p { margin: 4px 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.6; }
}
</style>
