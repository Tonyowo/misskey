<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_gaps_s">
	<div :class="$style.tabs">
		<button v-for="key in modes" :key="key" class="_button" :disabled="busy" :aria-pressed="mode === key" @click="select(key)">{{ key === 'show' ? labels.album : labels[key] }}</button>
		<button class="_button" :disabled="busy || loading" :aria-label="i18n.ts.reload" @click="load()"><i class="ti ti-refresh"></i></button>
	</div>
	<small v-if="mode !== 'review'">{{ mode === 'mine' ? labels.eligible : labels.how }}</small>
	<MkError v-if="failed" @retry="load()"/>
	<div v-else-if="visible.length" :class="mode === 'show' ? $style.grid : '_gaps_s'">
		<article v-for="item in visible" :key="item.note.id" :class="{ [$style.entry]: mode !== 'show', _panel: mode !== 'show' }">
			<MkA v-if="item.note.files?.length" :to="notePage(item.note)" :class="$style.image">
				<img :src="item.note.files[0].thumbnailUrl ?? item.note.files[0].url" loading="lazy" :alt="item.note.files[0].comment || item.note.text || labels.album"/>
				<span v-if="item.note.files.length > 1"><i class="ti ti-photo"></i> {{ item.note.files.length }}</span>
			</MkA>
			<div :class="$style.body">
				<div :class="$style.credit">
					<MkA :to="userPage(item.note.user)" class="_nowrap"><MkUserName :user="item.note.user"/></MkA>
					<button v-if="mode === 'show' && $i" class="_button" :aria-label="i18n.ts.more" :disabled="busy" @click="menu(item, $event)"><i class="ti ti-dots"></i></button>
				</div>
				<template v-if="mode !== 'show'">
					<strong>{{ statusText(item.status) }}</strong>
					<MkTime v-if="item.submittedAt" :time="item.submittedAt"/>
					<MkA :to="notePage(item.note)" :class="$style.text">{{ item.note.text }}</MkA>
					<small v-if="item.reason">{{ item.reason }}</small>
				</template>
				<div v-if="mode !== 'show'" class="_buttons">
					<button v-for="action in actions(item)" :key="action" class="_button" :class="$style.action" :disabled="busy" @click="update(item, action)">{{ labels[action] }}</button>
				</div>
			</div>
		</article>
	</div>
	<MkLoading v-if="loading"/>
	<MkButton v-else-if="next" small rounded @click="load(next)">{{ i18n.ts.loadMore }}</MkButton>
	<small v-else-if="!failed && !visible.length">{{ mode === 'show' ? labels.noEntries : i18n.ts.nothing }}</small>
</section>
</template>

<script lang="ts" setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { $i, iAmModerator } from '@/i.js';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { notePage } from '@@/js/note.js';
import { userPage } from '@@/js/user.js';
import { useEventVisibility } from '@/composables/use-event-visibility.js';
import MkButton from '@/components/MkButton.vue';

const props = defineProps<{ announcementId: string; initialMine: boolean }>();
type Mode = 'show' | 'mine' | 'review';
type Item = entities.AnnouncementsAlbumResponse['items'][number];
type Action = entities.AnnouncementsAlbumUpdateRequest['action'];
const labels = i18n.ts._communityEvent;
const modes: Mode[] = ['show'];
if ($i) modes.push('mine');
if (iAmModerator) modes.push('review');
const mode = ref<Mode>(props.initialMine && $i ? 'mine' : 'show');
const items = shallowRef<Item[]>([]);
const allowed = useEventVisibility();
const visible = computed(() => items.value.filter(row => row.note.files?.length && allowed(row.note)));
const next = ref<string | null>(null);
const busy = ref(false);
const loading = ref(false);
const failed = ref(false);
let request = 0;

useGlobalEvent('noteDeleted', id => {
	items.value = items.value.filter(row => row.note.id !== id);
});
useGlobalEvent('authorExcluded', id => {
	items.value = items.value.filter(row => row.note.userId !== id);
});
useGlobalEvent('noteUpdated', note => {
	if (items.value.some(row => row.note.id === note.id)) void load();
});

function statusText(status: string) {
	return status === 'appeal' ? labels.appeal : labels[status as keyof typeof labels];
}

function actions({ note, status }: Item): Action[] {
	if (!$i) return [];
	if (note.userId === $i.id) {
		if (status === 'available' || status === 'withdrawn') return ['grant'];
		return status === 'paused' ? ['appeal', 'withdraw'] : ['withdraw'];
	}
	if (mode.value === 'show') return iAmModerator ? ['pause'] : ['dispute'];
	return status === 'paused' ? [] : ['approve', 'pause'];
}

function select(key: Mode) {
	mode.value = key;
	void load();
}

function menu(item: Item, ev: MouseEvent) {
	os.popupMenu(actions(item).map(action => ({
		text: labels[action],
		action: () => update(item, action),
	})), ev.currentTarget as HTMLElement);
}

async function load(untilId?: string) {
	const current = ++request;
	loading.value = true;
	failed.value = false;
	if (!untilId) items.value = [];
	next.value = null;
	try {
		const data = await misskeyApi('announcements/album', { announcementId: props.announcementId, mode: mode.value, untilId }, undefined, AbortSignal.timeout(15000));
		if (request !== current) return;
		items.value = items.value.concat(data.items);
		next.value = data.next;
	} catch {
		if (current === request) failed.value = true;
	} finally {
		if (current === request) loading.value = false;
	}
}

async function update(item: Item, action: Action) {
	if (busy.value) return;
	busy.value = true;
	const title = labels[action];
	try {
		let reason = '';
		if (action === 'pause' || action === 'dispute' || action === 'appeal') {
			const answer = await os.inputText({ title, text: action === 'dispute' ? labels.disputeHint : labels.reason, minLength: 1, maxLength: 300 });
			if (answer.canceled || !answer.result.trim()) return;
			reason = answer.result.trim();
		} else {
			const text = action === 'grant' ? labels.consent : action === 'withdraw' ? labels.withdrawHint : item.note.text ?? '';
			if ((await os.confirm({ type: 'question', title, text, okText: title })).canceled) return;
		}
		await misskeyApi('announcements/album-update', { announcementId: props.announcementId, noteId: item.note.id, version: item.version, action, reason }, undefined, AbortSignal.timeout(15000));
		os.success();
		await load();
	} catch {
		await os.alert({ type: 'error', text: labels.changed });
		await load();
	} finally {
		busy.value = false;
	}
}

let active = false;

function start() {
	if (active) return;
	active = true;
	void load();
	window.document.addEventListener('visibilitychange', revalidate);
}

function revalidate() {
	if (!window.document.hidden && !busy.value) void load();
}

function stop() {
	active = false;
	request++;
	items.value = [];
	window.document.removeEventListener('visibilitychange', revalidate);
}

onMounted(start);
onActivated(start);
onBeforeUnmount(stop);
onDeactivated(stop);
</script>

<style module lang="scss">
.tabs {
	margin-top: 8px;
	display: flex;
	align-items: center;
	gap: clamp(8px, 3vw, 20px);
	flex-wrap: wrap;

	button { min-height: 44px; font-weight: 600; }
	button:last-child { margin-left: auto; width: 32px; }
	button[aria-pressed=true] { color: var(--MI_THEME-accent); box-shadow: inset 0 -3px var(--MI_THEME-accent); }
}

.grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 12px 8px;

	article { min-width: 0; }
	.body { font-size: 13px; }
}

.image {
	position: relative;
	display: block;
	img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 12px; }
	span { position: absolute; right: 6px; bottom: 6px; color: white; background: #0009; padding: 3px 6px; border-radius: 8px; font-size: 12px; }
}

.entry {
	display: grid;
	grid-template-columns: min(32%, 144px) minmax(0, 1fr);
	padding: 12px;
	gap: 12px;
}

.body {
	padding: 0 2px;
	overflow-wrap: anywhere;

	strong { display: inline-block; margin: 4px 8px 4px 0; color: var(--MI_THEME-accent); }
	time { font-size: 12px; }
}

.credit {
	display: flex;
	align-items: center;
	justify-content: space-between;
	font-weight: 600;
	min-height: 36px;
	button { flex: 0 0 36px; height: 36px; }
}

.text {
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
}

.action {
	color: var(--MI_THEME-accent);
	min-height: 40px;
	font-size: 13px;
}
</style>
