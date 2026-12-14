<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :tabs="tabs">
	<div class="_spacer _gaps" style="--MI_SPACER-w: 740px;">
		<MkPagination v-if="tab === 'likes'" :paginator="likes">
			<template #empty><MkResult type="empty" :text="labels.noLikes"/></template>
			<template #default="{ items }">
				<div class="_gaps">
					<MkNote v-for="item in items" :key="item.id" :note="item.note" withHardMute class="_panel"/>
				</div>
			</template>
		</MkPagination>
		<MkNotesTimeline v-else-if="tab === 'comments'" :paginator="comments" :withControl="false">
			<template #empty><MkResult type="empty" :text="labels.noComments"/></template>
		</MkNotesTimeline>
		<template v-else>
			<div class="_panel _gaps_s" :class="$style.options">
				<div :class="$style.bar">
					<label><input type="checkbox" :checked="enabled" @change="toggle"/> {{ labels.saveViews }}</label>
					<button class="_textButton" :disabled="!items.length && !failed" @click="clear(labels.clearHistory)">{{ i18n.ts.clear }}</button>
				</div>
				<small>{{ labels.historyHint }}</small>
				<MkInfo v-if="failed" warn>{{ labels.storageError }}</MkInfo>
			</div>
			<MkResult v-if="!items.length" type="empty" :text="labels.noViews"/>
			<div v-for="entry in visible" :key="entry.value" class="_panel">
				<div :class="$style.bar">
					<MkTime :time="entry.time" mode="detail"/>
					<button class="_textButton" @click="remove(entry.value)">{{ i18n.ts.remove }}</button>
				</div>
				<MkLoading v-if="!loaded.has(entry.value)"/>
				<MkNote v-else-if="loaded.get(entry.value)" :note="loaded.get(entry.value)!" withHardMute/>
				<div v-else :class="$style.bar">
					{{ labels.unavailable }}
					<button class="_textButton" @click="load(entry.value)">{{ i18n.ts.retry }}</button>
				</div>
			</div>
			<MkButton v-if="visible.length < items.length" rounded center @click="limit += 5">{{ i18n.ts.loadMore }}</MkButton>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw, onActivated, onDeactivated, ref, shallowReactive, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkPagination from '@/components/MkPagination.vue';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import MkNote from '@/components/MkNote.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { Paginator } from '@/utility/paginator.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { canRemember } from '@/utility/community-history.js';
import { useCommunityHistory } from '@/composables/use-community-history.js';

const props = defineProps<{ initialTab?: string }>();
const me = ensureSignin();
const router = useRouter();
const labels = i18n.ts._communitySearch;
const tabs = [
	{ key: 'likes', title: labels.likes },
	{ key: 'comments', title: labels.comments },
	{ key: 'history', title: labels.history },
];
const tab = computed({
	get: () => tabs.find(t => t.key === props.initialTab)?.key ?? 'likes',
	set: (value: string) => router.replace('/my/activity', { query: { tab: value } }),
});
const likes = markRaw(new Paginator('users/reactions', { limit: 15, params: { userId: me.id, likesOnly: true } }));
const comments = markRaw(new Paginator('users/notes', { limit: 15, params: { userId: me.id, repliesOnly: true, withChannelNotes: true } }));
const { items, failed, enabled, toggle, remove, clear } = useCommunityHistory(me.id, 'views');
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
onActivated(() => { active.value = true; });
onDeactivated(() => {
	active.value = false;
	limit.value = 5;
});
definePage(() => ({ title: labels.activity, icon: 'ti ti-history' }));
</script>

<style lang="scss" module>
.options {
	padding: 12px 16px;
	line-height: 1.65;

	.bar {
		padding: 0;
	}

	small {
		opacity: .76;
	}
}

.bar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	padding: 4px 16px;
	gap: 8px;
	font-size: .92em;

	button, label {
		cursor: pointer;
		padding: 10px 0;
	}
}
</style>
