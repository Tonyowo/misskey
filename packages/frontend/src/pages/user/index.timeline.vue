<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkStickyContainer>
	<template v-if="!local" #header>
		<MkTab
			v-model="tab"
			:tabs="[
				{ key: 'featured', label: i18n.ts.featured },
				{ key: 'notes', label: i18n.ts.notes },
				{ key: 'all', label: i18n.ts.all },
				{ key: 'files', label: i18n.ts.withFiles },
			]"
			:class="$style.tab"
		>
		</MkTab>
	</template>
	<MkNotesTimeline v-if="tab === 'featured'" :noGap="!local" :homeCard="local" :withControl="!local || withControl" :paginator="featuredPaginator" :pullToRefresh="false" :class="$style.tl"/>
	<MkNotesTimeline v-else :noGap="!local" :homeCard="local" :withControl="!local || withControl" :paginator="notesPaginator" :pullToRefresh="false" :class="$style.tl"/>
</MkStickyContainer>
</template>

<script lang="ts" setup>
import { ref, computed, markRaw } from 'vue';
import * as Misskey from 'misskey-js';
import { useLibraryFilters } from '../library/filters.js';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import MkTab from '@/components/MkTab.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { Paginator } from '@/utility/paginator.js';

const props = defineProps<{
	user: Misskey.entities.UserDetailed;
	withControl?: boolean;
	view?: 'replies' | 'featured';
}>();

const local = computed(() => props.user.host == null && instance.federation === 'none');
const tab = ref<'featured' | 'notes' | 'all' | 'files'>((props.view === 'featured') ? 'featured' : 'all');

const featuredPaginator = markRaw(new Paginator('users/featured-notes', {
	limit: 10,
	params: {
		userId: props.user.id,
	},
}));

const notesPaginator = markRaw(new Paginator('users/notes', {
	limit: 10,
	computedParams: computed(() => ({
		userId: props.user.id,
		profileView: local.value ? (props.view === 'replies' ? 'replies' as const : 'posts' as const) : undefined,
		withRenotes: tab.value === 'all',
		withReplies: local.value ? props.view === 'replies' : tab.value === 'all',
		withChannelNotes: tab.value === 'all',
		withFiles: tab.value === 'files',
	})),
}));

useLibraryFilters(props.view === 'featured' ? featuredPaginator : notesPaginator, computed(() => !local.value || !!props.withControl));

defineExpose({
	reload: () => (tab.value === 'featured' ? featuredPaginator : notesPaginator).reload(),
});
</script>

<style lang="scss" module>
.tab {
	padding: calc(var(--MI-margin) / 2) 0;
	background: var(--MI_THEME-bg);
}

.tl {
	background: var(--MI_THEME-bg);
	border-radius: var(--MI-radius);
	overflow: clip;
}
</style>
