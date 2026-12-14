<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer _gaps" style="--MI_SPACER-w: 740px;">
	<div v-if="failed" class="_panel" :class="$style.error" role="alert">
		{{ i18n.ts._community.topicSyncError }}
		<MkButton small rounded @click="refresh">{{ i18n.ts.retry }}</MkButton>
	</div>
	<template v-if="subscriptions">
		<MkLoading v-if="loading"/>
		<template v-else-if="!failed">
			<section v-if="topics.length" class="_panel" :class="$style.panel">
				<h2 :class="$style.title">{{ i18n.ts._community.myTopics }} <small>{{ topics.length }}</small></h2>
				<div :class="$style.chips">
					<MkA v-for="tag in topics" :key="tag" :to="topicPath(tag)" class="_nowrap">#{{ tag }}</MkA>
					<button type="button" class="_button" @click="emit('browse')"><i class="ti ti-plus" aria-hidden="true"></i> {{ i18n.ts._community.findTopics }}</button>
				</div>
			</section>
			<MkResult v-else type="empty" :text="i18n.ts._community.topicsHint">
				<MkButton primary rounded @click="emit('browse')">{{ i18n.ts._community.findTopics }}</MkButton>
			</MkResult>
			<template v-if="feed">
				<h2 :class="$style.title">{{ i18n.ts._community.topicFeed }}</h2>
				<MkNotesTimeline :key="JSON.stringify(topics)" :paginator="feed"/>
			</template>
		</template>
	</template>
	<template v-else>
		<MkInput v-model="input" type="search" :placeholder="i18n.ts._community.topicsSearch" :ariaLabel="i18n.ts._community.topicsSearch" large @enter="openTopic">
			<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
			<template v-if="term" #suffix>
				<button type="button" class="_button" :class="$style.open" :aria-label="i18n.ts.search" @click="openTopic"><i class="ti ti-arrow-right" aria-hidden="true"></i></button>
			</template>
		</MkInput>
		<section class="_panel" :class="$style.panel">
			<h2 :class="$style.title">{{ input.trim() ? i18n.ts.searchResult : i18n.ts._community.recentTopics }}</h2>
			<MkInfo v-if="input.trim() && !term" warn>{{ i18n.ts._community.invalidTopic }}</MkInfo>
			<template v-else>
				<div v-for="tag in results" :key="tag" :class="$style.row">
					<MkA :to="topicPath(tag)" :class="$style.name">
						<i class="ti ti-hash" aria-hidden="true"></i>
						<b class="_nowrap">{{ tag }}</b>
					</MkA>
					<button
						v-if="$i"
						type="button"
						class="_button"
						:class="$style.follow"
						:aria-label="(topics.includes(tag) ? i18n.ts._community.stopFollowingTopic : i18n.ts._community.followTopic) + ' #' + tag"
						:aria-pressed="topics.includes(tag)"
						:disabled="loading || saving || failed"
						@click="toggle(tag)"
					>
						<i :class="topics.includes(tag) ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i>
						{{ topics.includes(tag) ? i18n.ts._community.followingTopic : i18n.ts._community.subscriptions }}
					</button>
				</div>
				<MkLoading v-if="searching"/>
				<MkError v-else-if="searchFailed" @retry="search"/>
				<MkResult v-else-if="!results.length" type="empty" :text="i18n.ts._community.topicsEmpty"/>
			</template>
		</section>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, watch } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { topicName, topicNames, topicPath, topicQuery } from '@/utility/community-topics.js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import { Paginator } from '@/utility/paginator.js';

const props = defineProps<{ subscriptions: boolean; initialQuery?: string }>();
const emit = defineEmits<{ browse: [] }>();
const router = useRouter();
const { topics, loading, saving, failed, refresh, toggle } = useTopicSubscriptions();
const input = ref(props.initialQuery ?? '');
watch(() => props.initialQuery, value => { input.value = value ?? ''; });
const term = computed(() => topicName(input.value));
const searching = ref(false);
const searchFailed = ref(false);
const results = ref<string[]>([]);
const feed = computed(() => topics.value.length ? new Paginator('notes/search-by-tag', {
	limit: 15,
	params: { query: topicQuery(topics.value) },
}) : null);

let generation = 0;
let timer: number | undefined;

function openTopic() {
	if (term.value) router.push('/tags/:tag', { params: { tag: term.value } });
}

async function search() {
	const id = ++generation;
	const tag = term.value;
	searching.value = true;
	searchFailed.value = false;
	try {
		const items = tag
			? await misskeyApi('hashtags/search', { query: tag, limit: 15 })
			: (await misskeyApiGet('hashtags/trend')).map(item => item.tag);
		if (generation === id) results.value = topicNames(tag ? [tag, ...items] : items);
	} catch {
		if (generation === id) searchFailed.value = true;
	} finally {
		if (generation === id) searching.value = false;
	}
}

watch([input, () => props.subscriptions], () => {
	window.clearTimeout(timer);
	generation++;
	searchFailed.value = false;
	results.value = term.value ? [term.value] : [];
	searching.value = false;
	if (props.subscriptions || (input.value.trim() && !term.value)) return;
	if (term.value) {
		searching.value = true;
		timer = window.setTimeout(search, 250);
	} else {
		void search();
	}
}, { immediate: true });

onUnmounted(() => {
	window.clearTimeout(timer);
	generation++;
});
</script>

<style lang="scss" module>
.open {
	pointer-events: auto;
	width: 44px;
	height: 44px;
}

.panel, .error {
	padding: 16px;
}

.title {
	font-size: 1em;
	margin: 0;
}

.panel h2 {
	margin-bottom: 12px;

	small {
		opacity: .7;
	}
}

.row, .error {
	display: flex;
	gap: 12px;
	align-items: center;
	justify-content: space-between;
}

.row {
	padding: 10px 0;

	& + & {
		border-top: 1px solid var(--MI_THEME-divider);
	}
}

.name {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
	flex: 1;
	min-height: 44px;

	i {
		border-radius: 12px;
		padding: 10px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
}

.follow {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	border-radius: 24px;
	padding: 10px 14px;
	font-size: .9em;

	&[aria-pressed=true] {
		background: var(--MI_THEME-buttonBg);
		color: var(--MI_THEME-fg);
	}
}

.chips {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	max-height: 145px;
	overflow: auto;

	a, button {
		border-radius: 22px;
		padding: 9px 12px;
		font-size: .92em;
		background: var(--MI_THEME-buttonBg);
	}

	button {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
}
</style>
