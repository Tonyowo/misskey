<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_buttons" :class="$style.controls">
	<MkA class="_link" :to="topicPath(episode.work)">{{ labels.general }}</MkA>
	<template v-if="$i">
		<MkButton v-if="failed" small @click="refresh">{{ i18n.ts.retry }}</MkButton>
		<MkButton v-else small rounded :disabled="loading || saving" @click="toggle(tag)">
			<i :class="topics.includes(tag) ? 'ti ti-check' : 'ti ti-bell'"></i>
			{{ topics.includes(tag) ? labels.subscribed : labels.subscriptions }}
		</MkButton>
		<MkButton v-if="watchFailed" small @click="refreshProgress">{{ i18n.ts.retry }}</MkButton>
		<MkButton v-else-if="watched < episode.number" small rounded :disabled="!watchlist || savingProgress || progressLoading" @click="track">
			<i class="ti ti-list-check"></i> {{ labels.trackHere }}
		</MkButton>
		<MkA v-else class="_link" to="/explore#subscriptions"><i class="ti ti-check"></i> {{ i18n.ts._watchlist.list }}</MkA>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted } from 'vue';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import { topicPath } from '@/utility/community-topics.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { refreshProgress, savingProgress, progressLoading, saveProgress, watchlist, watchFailed } from '@/composables/use-watchlist.js';

const props = defineProps<{ tag: string; episode: { work: string; number: number } }>();
const labels = i18n.ts._communityEvent;
const { topics, loading, saving, failed, refresh, toggle } = useTopicSubscriptions();
const watched = computed(() => watchlist.value?.get(props.episode.work)?.watched ?? 0);
onMounted(refreshProgress);

async function track() {
	const { work, number } = props.episode;
	if ((await os.confirm({ type: 'question', okText: labels.trackHere, text: i18n.tsx._communityEvent.trackConfirm({ n: number }) })).canceled) return;
	await refreshProgress();
	if (!watchFailed.value && watched.value < number) await saveProgress(work, { watched: number, protect: watchlist.value?.get(work)?.protect ?? true });
}
</script>

<style module lang="scss">
.controls {
	margin-top: 12px;
	align-items: center;
	> * { min-height: 40px; display: inline-flex; align-items: center; }
}
</style>
