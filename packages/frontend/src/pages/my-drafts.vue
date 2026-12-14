<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" style="--MI_SPACER-w: 700px;">
		<div :class="$style.shortcuts">
			<button class="_button _panel" @click="openCloud(false)"><i class="ti ti-cloud" aria-hidden="true"></i>{{ i18n.ts._community.cloudDrafts }}</button>
			<button class="_button _panel" @click="openCloud(true)"><i class="ti ti-calendar-time" aria-hidden="true"></i>{{ i18n.ts._drafts.listScheduledNotes }}</button>
		</div>
		<section class="_panel" :class="$style.section">
			<h2><i class="ti ti-device-mobile" aria-hidden="true"></i> {{ i18n.ts._community.localDrafts }} ({{ drafts.length }})</h2>
			<p>{{ i18n.ts._community.localInfo }}</p>
			<MkResult v-if="!drafts.length" type="empty" :text="i18n.ts._drafts.noDrafts">
				<MkButton rounded primary @click="newPost">{{ i18n.ts._community.newPost }}</MkButton>
			</MkResult>
			<article v-for="draft in drafts" :key="draft.key" :class="$style.draft">
				<div :class="$style.meta">
					<span>{{ draft.editId ? i18n.ts.edit : draft.replyId ? i18n.ts.reply : draft.renoteId ? i18n.ts.quote : draft.channelId ? i18n.ts.channel : i18n.ts.note }}</span>
					<MkTime :time="draft.updatedAt"/>
				</div>
				<div :class="$style.preview">{{ draft.preview == null ? i18n.ts._community.privateDraft : draft.preview || i18n.ts.draft }}</div>
				<div class="_buttons">
					<MkButton small rounded :disabled="opening" @click="resume(draft)"><i class="ti ti-pencil" aria-hidden="true"></i> {{ i18n.ts._community.resume }}</MkButton>
					<MkButton small rounded transparent danger :disabled="opening" @click="remove(draft)">{{ i18n.ts.delete }}</MkButton>
				</div>
			</article>
		</section>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { defineAsyncComponent, onActivated, onMounted, onUnmounted, ref } from 'vue';
import type { entities } from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import { ensureSignin } from '@/i.js';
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
	const { canceled } = await os.confirm({ type: 'warning', text: i18n.ts._drafts.deleteAreYouSure });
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
	title: i18n.ts.draftsAndScheduledNotes,
	icon: 'ti ti-file-text',
}));
</script>

<style lang="scss" module>
.shortcuts {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;

	button {
		display: grid;
		align-content: center;
		justify-items: center;
		padding: 18px 6px;
		gap: 8px;
		background: var(--MI_THEME-panel);
		border-radius: var(--MI-radius);

		i {
			font-size: 1.5em;
			color: var(--MI_THEME-accent);
		}

		&:hover {
			background: var(--MI_THEME-panelHighlight);
		}
	}
}

.section {
	padding: 18px;

	h2 {
		margin: 0;
		font-size: 1.05em;
	}

	p {
		font-size: .9em;
		opacity: .75;
	}
}

.draft {
	border-top: 1px solid var(--MI_THEME-divider);
	padding: 16px 0;
}

.meta {
	display: flex;
	justify-content: space-between;
	opacity: .75;
	font-size: .9em;
}

.preview {
	margin: 12px 0;
	overflow-wrap: anywhere;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
}
</style>
