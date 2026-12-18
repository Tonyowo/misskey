<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="layout.bar" :title="title" fallback="/my">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="layout.body">
		<div :class="layout.tabs">
			<button v-for="item in tabs" :key="item.key" class="_button" :aria-pressed="tab === item.key" @click="tab = item.key">{{ item.title }}</button>
		</div>
		<template v-if="tab === 'history'">
			<div v-if="manage || failed || !enabled || !items.length" :class="$style.options">
				<label><input type="checkbox" :checked="enabled" @change="toggle"/> {{ labels.saveViews }}</label>
				<small>{{ labels.historyHint }}</small>
				<MkInfo v-if="failed" warn>{{ labels.storageError }}</MkInfo>
				<button v-if="failed && !items.length" class="_textButton" @click="clear(labels.clearHistory)">{{ library.clearViews }}</button>
			</div>
			<MkResult v-if="!items.length && !failed && enabled" type="empty" emptyIcon="ti-history" :text="labels.noViews"/>
			<template v-for="(entry, index) in visible" :key="entry.value">
				<div v-if="!index || differentDay(entry.time, visible[index - 1].time)" :class="layout.heading">
					<span>{{ dayLabel(entry.time) }}</span>
					<button v-if="!index" class="_button" @click="clear(labels.clearHistory)">{{ library.clearViews }}</button>
				</div>
				<div v-if="!loaded.has(entry.value)" :class="layout.row"><MkLoading/></div>
				<template v-else-if="loaded.get(entry.value)">
					<div v-if="full">
						<MkTime :time="entry.time" mode="detail"/>
						<button v-if="manage" class="_textButton" @click="remove(entry.value)">{{ i18n.ts.remove }}</button>
						<MkNote :note="loaded.get(entry.value)!" withHardMute homeCard/>
					</div>
					<XEntry v-else :note="loaded.get(entry.value)!" :time="new Date(entry.time).toISOString()">
						<template v-if="manage" #default>
							<button class="_textButton" @click="remove(entry.value)">{{ i18n.ts.remove }}</button>
						</template>
					</XEntry>
				</template>
				<div v-else :class="layout.row">
					{{ labels.unavailable }}
					<button class="_textButton" @click="load(entry.value)">{{ i18n.ts.retry }}</button>
					<button class="_textButton" @click="remove(entry.value)">{{ i18n.ts.remove }}</button>
				</div>
			</template>
			<MkButton v-if="visible.length < items.length" rounded center @click="limit += 5">{{ i18n.ts.loadMore }}</MkButton>
		</template>
		<MkPagination v-else :key="tab + likesOnly" :paginator="tab === 'likes' ? likes : comments">
			<template #empty><MkResult type="empty" :emptyIcon="activityIcon" :text="tab === 'comments' ? labels.noComments : likesOnly ? labels.noLikes : i18n.ts._communityContent.noReactions"/></template>
			<template #default>
				<div>
					<template v-for="(entry, index) in records" :key="entry.id">
						<h2 v-if="!index || differentDay(entry.time, records[index - 1].time)" :class="layout.heading">{{ dayLabel(entry.time) }}</h2>
						<MkNote v-if="full" :note="entry.note" withHardMute homeCard/>
						<XEntry v-else :note="entry.note" :time="entry.time" :comment="tab === 'comments'"/>
					</template>
				</div>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw, onActivated, onDeactivated, ref, shallowReactive, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkPagination from '@/components/MkPagination.vue';
import layout from './library/library.module.scss';
import XEntry from './library/entry.vue';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import { dayLabel, differentDay } from './library/dates.js';
import * as os from '@/os.js';
import type { MenuItem } from '@/types/menu.js';
import MkNote from '@/components/MkNote.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { useGlobalEvent } from '@/events.js';
import { isLikeReaction } from '@/utility/like-reaction.js';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { removeActivityNote } from '@/utility/community-content.js';
import { Paginator } from '@/utility/paginator.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { canRemember } from '@/utility/community-history.js';
import { useCommunityHistory } from '@/composables/use-community-history.js';

const props = defineProps<{ initialTab?: string }>();
const me = ensureSignin();
const router = useRouter();
const labels = i18n.ts._communitySearch;
const library = i18n.ts._communityLibrary;
const tabs = [
	{ key: 'history', title: labels.history },
	{ key: 'likes', title: i18n.ts._communityProfile.liked },
	{ key: 'comments', title: labels.comments },
];
const tab = computed({
	get: () => tabs.find(t => t.key === props.initialTab)?.key ?? 'likes',
	set: (value: string) => router.replace('/my/activity', { query: { tab: value } }),
});
const likesOnly = ref(true);
const full = ref(false);
const manage = ref(false);
const title = computed(() => tab.value === 'likes' && !likesOnly.value
	? i18n.ts._community.likes : tabs.find(item => item.key === tab.value)!.title);
const likes = computed(() => markRaw(new Paginator('users/reactions', { limit: 15, params: { userId: me.id, likesOnly: likesOnly.value } })));
const comments = markRaw(new Paginator('users/notes', { limit: 15, params: { userId: me.id, repliesOnly: true, withChannelNotes: true } }));
const { items, failed, enabled, toggle, remove, clear } = useCommunityHistory(me.id, 'views');
const records = computed(() => tab.value === 'comments'
	? comments.items.value.map(note => ({ id: note.id, time: note.createdAt, note }))
	: likes.value.items.value.map(item => ({ id: item.id, time: item.createdAt, note: item.note })));

function menu(ev: PointerEvent) {
	const actions: MenuItem[] = [{ type: 'switch', text: library.full, ref: full }];
	if (tab.value === 'likes') actions.push({ type: 'switch', text: i18n.ts._communityContent.onlyLikes, ref: likesOnly });
	if (tab.value === 'history') actions.push({
		type: 'switch', text: i18n.ts.manage, caption: labels.saveViews, ref: manage,
	}, { type: 'label', text: labels.historyHint });
	os.popupMenu(actions, ev.currentTarget ?? ev.target);
}

const active = ref(true);
const limit = ref(5);
const visible = computed(() => active.value && tab.value === 'history' ? items.value.slice(0, limit.value) : []);
const loaded = shallowReactive(new Map<string, entities.Note | null>());
const loading = new Set<string>();

async function load(id: string) {
	if (loading.has(id)) return;
	loading.add(id);
	loaded.delete(id);
	try {
		const note = await misskeyApi('notes/show', { noteId: id });
		if (visible.value.some(entry => entry.value === id)) loaded.set(id, canRemember(note) ? note : null);
	} catch {
		if (visible.value.some(entry => entry.value === id)) loaded.set(id, null);
	} finally {
		loading.delete(id);
	}
}

watch(visible, entries => {
	const ids = new Set(entries.map(entry => entry.value));
	for (const id of loaded.keys()) {
		if (!ids.has(id)) loaded.delete(id);
	}
	for (const id of ids) {
		if (!loaded.has(id)) void load(id);
	}
}, { immediate: true });
useGlobalEvent('noteDeleted', id => {
	comments.removeItem(id);
	removeActivityNote(likes.value, id);
	if (loaded.has(id)) loaded.set(id, null);
});
useGlobalEvent('myReactionChanged', (id, reaction) => {
	if (tab.value !== 'likes' || (reaction && (!likesOnly.value || isLikeReaction(reaction)))) return;
	if (active.value) removeActivityNote(likes.value, id);
});
onActivated(() => {
	if (!active.value && tab.value === 'likes') void likes.value.reload();
	active.value = true;
});
onDeactivated(() => {
	active.value = false;
	limit.value = 5;
});
const activityIcon = computed(() => tab.value === 'history' ? 'ti-history' : tab.value === 'comments' ? 'ti-message-circle' : likesOnly.value ? 'ti-heart' : 'ti-mood-happy');
definePage(() => ({ title: title.value, icon: 'ti ' + activityIcon.value }));
</script>

<style lang="scss" module>
.options {
	display: grid;
	gap: 8px;
	margin-top: 20px;
	line-height: 1.6;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
}
</style>
