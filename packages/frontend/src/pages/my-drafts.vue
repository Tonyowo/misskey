<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="[feed.bar, layout.bar, $style.bar]">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ i18n.ts._communityViewing.draftBox }}</strong>
			<button v-if="drafts.length > 1" class="_button" :disabled="opening" @click="resume(drafts[0])">{{ i18n.ts._community.resume }}</button>
		</div>
	</template>
	<div :class="[layout.body, $style.section]">
		<div :class="$style.shortcuts">
			<strong>{{ i18n.ts._community.localDrafts }}</strong>
			<button class="_button" @click="openCloud(false)">{{ i18n.ts._community.cloudDrafts }}</button>
			<button class="_button" @click="openCloud(true)">{{ i18n.ts.scheduled }}</button>
			<button v-if="drafts.length" class="_button" :class="$style.manage" :aria-label="i18n.ts.manage" :aria-pressed="manage" @click="manage = !manage"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</div>
		<MkResult v-if="!drafts.length" type="empty" emptyIcon="ti-file-pencil" :text="i18n.ts._drafts.noDrafts">
			<MkButton inline rounded primary @click="newPost">{{ i18n.ts._community.newPost }}</MkButton>
		</MkResult>
		<article v-for="draft in drafts" :key="draft.key" :class="$style.draft">
			<button class="_button" :class="$style.resume" :disabled="opening" @click="resume(draft)">
				<span :class="$style.copy">
					<span :class="$style.meta">
						<time v-if="Number.isFinite(Date.parse(draft.updatedAt)) && differentDay(draft.updatedAt, Date.now())">{{ dayLabel(draft.updatedAt) }} {{ timeLabel(draft.updatedAt) }}</time>
						<MkTime v-else :time="draft.updatedAt"/>
						· {{ audienceLabel(draft.privateAudience ?? draft.visibility) }}
						{{ draft.editId ? i18n.ts.edit : draft.replyId ? i18n.ts.reply : draft.renoteId ? i18n.ts.quote : draft.channelId ? i18n.ts.channel : '' }}
					</span>
					<strong :class="$style.preview">{{ draft.preview == null ? i18n.ts._community.privateDraft : draft.preview || i18n.ts.draft }}</strong>
					<span v-if="draft.hashtags" class="_nowrap" :class="$style.tags">{{ appendTopics('', draft.hashtags) }}</span>
				</span>
				<MkDriveFileThumbnail v-if="draft.cover && !shouldHideFileByDefault(draft.cover)" :file="draft.cover" fit="cover" :class="$style.cover"/>
			</button>
			<button v-if="manage" class="_button" :class="$style.remove" :disabled="opening" :aria-label="i18n.ts.delete" @click="remove(draft)"><i class="ti ti-trash" aria-hidden="true"></i></button>
		</article>
		<p>{{ i18n.ts._community.localInfo }}</p>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { defineAsyncComponent, onActivated, onMounted, onUnmounted, ref } from 'vue';
import { dayLabel, differentDay, timeLabel } from './library/dates.js';
import layout from './library/library.module.scss';
import feed from './community-feed.module.scss';
import type { entities } from 'misskey-js';
import { mainRouter, useRouter } from '@/router.js';
import { appendTopics } from '@/utility/community-content.js';
import { shouldHideFileByDefault } from '@/utility/sensitive-file.js';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import MkButton from '@/components/MkButton.vue';
import { ensureSignin } from '@/i.js';
import { audienceLabel } from '@/utility/audience-label.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { getDeviceDrafts, isRestorableDraft, readDrafts } from '@/utility/community-drafts.js';
import { miLocalStorage } from '@/local-storage.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';

type Draft = ReturnType<typeof getDeviceDrafts>[number];
const me = ensureSignin();
const drafts = ref<Draft[]>([]);
const opening = ref(false);
const manage = ref(false);

const router = useRouter();

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace('/my');
}

function refresh() {
	drafts.value = getDeviceDrafts(readDrafts(), me.id);
}

onMounted(() => {
	refresh();
	window.addEventListener('storage', refresh);
});
onActivated(refresh);
onUnmounted(() => window.removeEventListener('storage', refresh));

async function newPost() {
	await os.post();
	refresh();
}

async function remove(draft: Draft) {
	const { canceled } = await os.confirm({ type: 'warning', danger: true, okText: i18n.ts.delete, text: i18n.ts._drafts.deleteAreYouSure });
	if (canceled) return;
	const latest = readDrafts();
	if (latest[draft.key]?.updatedAt === draft.updatedAt) {
		delete latest[draft.key];
		miLocalStorage.setItemAsJson('drafts', latest);
	}
	refresh();
}

function unavailable() {
	return os.alert({ type: 'warning', text: i18n.ts._community.draftUnavailable });
}

async function resume(draft: Draft) {
	if (opening.value) return;
	opening.value = true;
	try {
		const load = (noteId?: string) => noteId ? misskeyApi('notes/show', { noteId }) : undefined;
		const [edit, reply, renote, channel] = await Promise.all([
			load(draft.editId), load(draft.replyId), load(draft.renoteId),
			draft.channelId ? misskeyApi('channels/show', { channelId: draft.channelId }) : undefined,
		]);
		if (edit && edit.userId !== me.id || reply?.isHidden || renote?.isHidden) return await unavailable();
		if (readDrafts()[draft.key]?.updatedAt !== draft.updatedAt) return;
		await os.post({
			localDraftKey: draft.key, cloudDraftId: draft.cloudId, editNote: edit, initialNote: edit,
			reply: edit?.reply ?? reply, renote: edit?.renote ?? renote,
			channel: edit?.channel ?? channel,
		});
	} catch {
		await unavailable();
	} finally {
		opening.value = false;
		refresh();
	}
}

function openCloud(scheduled: boolean) {
	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkNoteDraftsDialog.vue')), {
		scheduled,
	}, {
		restore: async (draft: entities.NoteDraft) => {
			if (!isRestorableDraft(draft, me.id)) return await unavailable();
			await os.post({ initialDraft: draft, channel: draft.channel, reply: draft.reply, renote: draft.renote });
			refresh();
		},
		closed: () => dispose(),
	});
}

definePage(() => ({
	title: i18n.ts._communityViewing.draftBox,
	icon: 'ti ti-file-pencil',
}));
</script>

<style lang="scss" module>
.bar {
	--home-width: var(--home-library-width, 770px);
	grid-template-columns: 90px 1fr 90px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	> button:first-child { width: 54px; }
	> button:last-child { font-size: 14px; color: var(--MI_THEME-accent); font-weight: 600; }
}

.section {
	--home-width: var(--home-library-width, 770px);
	p { font-size: .93rem; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
}

.shortcuts {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-bottom: 5px;
	font-size: 13px;
	flex-wrap: wrap;
	strong { color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); border-radius: 18px; padding: 7px 12px; }
	button { min-height: 44px; padding-inline: 8px; }
}

.shortcuts .manage {
	margin-left: auto;
	width: 44px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	&[aria-pressed=true] { color: var(--MI_THEME-accent); }
}

.draft {
	display: flex;
	gap: 8px;
	align-items: center;
	border-bottom: 1px solid var(--MI_THEME-divider);
	padding: 16px 0;
}

.copy { flex: 1; min-width: 0; }
.resume {
	display: flex;
	align-items: center;
	gap: 12px;
	flex: 1;
	min-width: 0;
	text-align: start;
	line-height: 1.6;
}

.meta, .tags { display: block; font-size: 13px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
.tags { color: var(--MI_THEME-accent); }
.resume .cover { flex: none; width: 80px; height: 80px; border-radius: 10px; overflow: clip; }
.remove { width: 36px; min-height: 44px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
.remove:hover { color: var(--MI_THEME-error); }
.preview {
	font-size: 1.07rem;
	color: var(--MI_THEME-fg);
	margin-top: 4px;
	overflow-wrap: anywhere;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
}

</style>
