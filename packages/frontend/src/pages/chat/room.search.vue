<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<div :class="$style.controls">
		<MkInput
			v-model="searchQuery"
			:placeholder="i18n.ts._groupChat.find"
			:ariaLabel="i18n.ts._groupChat.find"
			:maxLength="256"
			type="search"
			@enter="search()"
		>
			<template #prefix><i class="ti ti-search"></i></template>
		</MkInput>
		<MkButton primary rounded :disabled="!canSearch || loading" @click="search()">{{ i18n.ts._groupChat.search }}</MkButton>
	</div>
	<div :class="$style.filters">
		<button class="_button" :aria-pressed="mine" @click="mine = !mine"><i class="ti ti-user" aria-hidden="true"></i> {{ i18n.ts._roomDaily.mine }}</button>
		<button class="_button" :aria-pressed="files" @click="files = !files"><i class="ti ti-paperclip" aria-hidden="true"></i> {{ i18n.ts._roomDaily.attachments }}</button>
	</div>
	<MkFoldableSection v-if="searched">
		<template #header>{{ i18n.ts._groupChat.results }}</template>

		<div v-if="searchResults.length > 0" class="_gaps_s">
			<div v-for="message in searchResults" :key="message.id" :class="$style.searchResultItem">
				<XMessage :message="message" :isSearchResult="true" canLocate @locate="emit('locate', $event)" @deleted="emit('deleted', $event)"/>
			</div>
		</div>
		<MkResult v-else-if="!loading && !failed" type="empty" emptyIcon="ti-search" :text="i18n.ts._communitySearch.empty"/>
	</MkFoldableSection>
	<MkLoading v-if="loading"/>
	<MkError v-else-if="failed && !results.length" @retry="search()"/>
	<MkButton v-else-if="failed || more" rounded @click="search(results.length > 0)">{{ failed ? i18n.ts._viewFeedback.retryPage : i18n.ts.loadMore }}</MkButton>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type * as Misskey from 'misskey-js';
import XMessage from './XMessage.vue';
import MkButton from '@/components/MkButton.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkInput from '@/components/MkInput.vue';
import MkFoldableSection from '@/components/MkFoldableSection.vue';

const props = defineProps<{
	userId?: string;
	roomId?: string;
	deletedIds?: ReadonlySet<string>;
}>();

const emit = defineEmits<{ deleted: [id: string]; locate: [id: string] }>();

const searchQuery = ref('');
const searched = ref(false);
const results = ref<Misskey.entities.ChatMessage[]>([]);
const searchResults = computed(() => results.value.filter(m => !props.deletedIds?.has(m.id)).map(m =>
	m.replyId && props.deletedIds?.has(m.replyId) ? { ...m, replyPreview: null } : m));

const mine = ref(false);
const files = ref(false);
const loading = ref(false);
const failed = ref(false);
const more = ref(false);
const canSearch = computed(() => !!searchQuery.value.trim() || files.value);
let controller: AbortController | undefined;

function reset() {
	controller?.abort();
	controller = undefined;
	results.value = [];
	searched.value = more.value = failed.value = loading.value = false;
}

watch([searchQuery, () => props.roomId, () => props.userId], reset, { flush: 'sync' });
watch([mine, files], () => {
	reset();
	if (canSearch.value) void search();
});
onBeforeUnmount(() => controller?.abort());

async function search(append = false) {
	if (!canSearch.value || loading.value) return;
	if (!append) reset();
	const current = controller = new AbortController();
	loading.value = true;
	failed.value = false;
	const timeout = window.setTimeout(() => current.abort(), 20000);
	try {
		const page = await misskeyApi('chat/messages/search', {
			query: searchQuery.value.trim(), roomId: props.roomId, userId: props.userId,
			onlyMine: mine.value, withFiles: files.value, limit: 20,
			untilId: results.value.at(-1)?.id,
		}, undefined, current.signal);
		if (current.signal.aborted) return;
		results.value.push(...page);
		more.value = page.length === 20;
		searched.value = true;
	} catch {
		if (controller === current) failed.value = true;
	} finally {
		window.clearTimeout(timeout);
		if (controller === current) loading.value = false;
	}
}
</script>

<style lang="scss" module>
.controls {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: center;
	gap: 8px;
}

.filters {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	button {
		padding-inline: 12px;
		min-height: 44px;
		border-radius: 22px;
		background: var(--MI_THEME-panel);
		&[aria-pressed=true] {
			color: var(--MI_THEME-accent);
			background: var(--MI_THEME-accentedBg);
		}
	}
}

.searchResultItem {
	padding: 12px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 12px;
}
</style>
