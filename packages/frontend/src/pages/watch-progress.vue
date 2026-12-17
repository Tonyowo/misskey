<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div :class="$style.row">
		<strong>{{ fmt.released({ n: total }) }}</strong>
		<button v-if="$i && !current" class="_textButton" :disabled="disabled" @click="saveProgress(tag, { watched: 0, protect: true })">
			<i class="ti ti-plus" aria-hidden="true"></i> {{ action }}
		</button>
		<button v-if="current" class="_textButton" :disabled="disabled" @click="stop">{{ labels.stop }}</button>
	</div>
	<div v-if="watchFailed" role="alert">{{ i18n.ts._community.topicSyncError }} <button class="_textButton" @click="refreshProgress">{{ i18n.ts.retry }}</button></div>
	<template v-if="current">
		<div :class="$style.row">
			<label>{{ labels.progress }}
				<select :value="current.watched" :disabled="disabled" @change="change">
					<option value="0">{{ labels.notStarted }}</option>
					<option v-for="n in Math.max(total, current.watched)" :key="n" :value="n">{{ fmt.episode({ n }) }}</option>
				</select>
			</label>
			<small>{{ current.watched >= total ? labels.done : fmt.left({ n: total - current.watched }) }}</small>
		</div>
		<progress :value="current.watched" :max="total" :aria-label="labels.progress"></progress>
		<label :class="$style.protect"><input type="checkbox" :checked="current.protect" :disabled="disabled" @change="saveProgress(tag, { ...current, protect: !current.protect })"/> {{ labels.protect }}</label>
	</template>
	<div :class="$style.row">
		<label>{{ labels.discuss }}
			<select v-model="selected">
				<option v-for="n in total" :key="n" :value="n">{{ fmt.episode({ n }) }}</option>
			</select>
		</label>
		<MkA v-if="selected !== episode" :to="topicPath(episodeTag(tag, selected))" class="_link">{{ fmt.episode({ n: selected }) }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<button v-else-if="current && current.watched < selected" class="_textButton" :disabled="disabled" @click="saveProgress(tag, { ...current, watched: selected })">{{ labels.watched }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onActivated, ref, watch } from 'vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { confirm } from '@/os.js';
import { progressLoading, watchlist, refreshProgress, savingProgress, saveProgress, watchFailed } from '@/composables/use-watchlist.js';
import { topicPath } from '@/utility/community-topics.js';
import { episodeTag } from '@/utility/watchlist.js';

const props = defineProps<{ tag: string; total: number; episode?: number; category: string }>();
const labels = i18n.ts._watchlist;
const fmt = i18n.tsx._watchlist;
const action = computed(() => props.category === 'anime' ? labels.anime : props.category === 'screen' ? labels.drama : labels.track);
const current = computed(() => watchlist.value?.get(props.tag));
const disabled = computed(() => progressLoading.value || !watchlist.value || savingProgress.value || watchFailed.value);
const selected = ref(1);
watch([current, () => props.episode, () => props.total], () => {
	selected.value = props.episode ?? Math.min(props.total, (current.value?.watched ?? 0) + 1);
}, { immediate: true });
refreshProgress();
onActivated(refreshProgress);

function change(event: Event) {
	if (current.value) saveProgress(props.tag, { ...current.value, watched: Number((event.target as HTMLSelectElement).value) });
}

async function stop() {
	const key = props.tag;
	const { canceled } = await confirm({ type: 'warning', text: labels.confirm });
	if (!canceled) await saveProgress(key, null);
}
</script>

<style lang="scss" module>
.root {
	margin-top: 12px;
	padding: 6px 12px;
	border-radius: 14px;
	background: var(--MI_THEME-bg);
	font-size: .93rem;

	progress {
		display: block;
		width: 100%;
		height: 6px;
		accent-color: var(--MI_THEME-accent);
	}

	select {
		color: inherit;
		background: var(--MI_THEME-panel);
		padding: 6px;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 10px;
		min-height: 36px;
	}
}

.row, .protect {
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 44px;
	flex-wrap: wrap;
}

.row {
	justify-content: space-between;
	button, a { line-height: 40px; }
}

.protect input { accent-color: var(--MI_THEME-accent); }
</style>
