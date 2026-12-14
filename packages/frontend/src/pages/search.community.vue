<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer _gaps" style="--MI_SPACER-w: 760px;">
	<div :class="$style.row">
		<MkInput v-model="input" :class="$style.grow" large autofocus type="search" :maxLength="100" :ariaLabel="i18n.ts.search" :placeholder="notesSearchAvailable ? labels.placeholder : labels.shortHint" @enter="submit(input)">
			<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
		</MkInput>
		<MkButton primary rounded :disabled="!input.trim()" @click="submit(input)">{{ i18n.ts.search }}</MkButton>
	</div>
	<div :class="$style.row">
		<div :class="[$style.row, $style.tabs, $style.grow]">
			<button v-for="item in tabs" :key="item.key" class="_button" :aria-pressed="tab === item.key" @click="tab = item.key">{{ item.title }}</button>
		</div>
		<button v-if="notesSearchAvailable || usersSearchAvailable" class="_textButton" :class="$style.advanced" :aria-label="labels.advanced" :title="labels.advanced" @click="emit('advanced', input)"><i class="ti ti-adjustments" aria-hidden="true"></i></button>
	</div>
	<div v-if="suggestions.length" :class="$style.chips">
		<button v-for="word in suggestions" :key="word" class="_button _nowrap" @click="submit(word)">{{ word }}</button>
	</div>
	<MkInfo v-if="failed" warn>{{ labels.storageError }}</MkInfo>
	<XResults v-if="query" :key="JSON.stringify([query, tab, revision])" :query="query" :tab="tab" :tabs="tabs" @select="tab = $event"/>
	<template v-else>
		<section v-if="$i" class="_panel _gaps_s" :class="$style.panel">
			<div :class="$style.row">
				<strong :class="$style.grow">{{ labels.recent }}</strong>
				<button class="_textButton" :disabled="!items.length && !failed" @click="clear(labels.clearSearches)">{{ i18n.ts.clear }}</button>
			</div>
			<div v-if="items.length" :class="$style.chips">
				<span v-for="item in items" :key="item.value" :class="$style.row">
					<button class="_button _nowrap" @click="submit(item.value)">{{ item.value }}</button>
					<button class="_button" :aria-label="i18n.ts.remove + ' ' + item.value" @click="remove(item.value)"><i class="ti ti-x" aria-hidden="true"></i></button>
				</span>
			</div>
			<label><input type="checkbox" :checked="enabled" @change="toggle"/> {{ labels.saveSearches }}</label>
			<small>{{ labels.recentHint }}</small>
		</section>
		<section class="_panel _gaps" :class="$style.panel">
			<strong><i class="ti ti-flame" aria-hidden="true"></i> {{ labels.trending }}</strong>
			<MkLoading v-if="loading"/>
			<MkError v-else-if="error" @retry="trends"/>
			<div v-else-if="tags.length" :class="$style.chips">
				<MkA v-for="tag in tags" :key="tag" class="_nowrap" :to="topicPath(tag)">#{{ tag }}</MkA>
			</div>
			<MkResult v-else type="empty" :text="i18n.ts._community.topicsEmpty"/>
		</section>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import XResults from './search.results.vue';
import MkInput from '@/components/MkInput.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useCommunityHistory } from '@/composables/use-community-history.js';
import { normalizeQuery } from '@/utility/community-history.js';
import { topicNames, topicPath } from '@/utility/community-topics.js';
import { notesSearchAvailable, usersSearchAvailable } from '@/utility/check-permissions.js';
import { misskeyApiGet } from '@/utility/misskey-api.js';

const emit = defineEmits<{ advanced: [query: string] }>();
const labels = i18n.ts._communitySearch;
const tabs = [
	{ key: 'all', title: labels.all },
	...notesSearchAvailable ? [{ key: 'notes', title: i18n.ts.notes }] : [],
	...usersSearchAvailable ? [{ key: 'users', title: i18n.ts.users }] : [],
	{ key: 'topics', title: i18n.ts._community.topic },
	{ key: 'channels', title: i18n.ts.channel },
	...$i?.policies.chatAvailability === 'available' ? [{ key: 'groups', title: labels.groups }] : [],
];
const { items, enabled, failed, add, remove, toggle, clear } = useCommunityHistory($i?.id, 'searches');
const tab = ref('all');
const input = ref('');
const query = ref('');
const revision = ref(0);
const tags = ref<string[]>([]);
const loading = ref(false);
const error = ref(false);
const suggestions = computed(() => {
	const term = normalizeQuery(input.value).toLowerCase();
	if (!term || term === query.value.toLowerCase()) return [];
	const words = [...items.value.map(item => item.value), ...tags.value.map(tag => '#' + tag)];
	return [...new Set(words.filter(word => word.toLowerCase().includes(term)))].slice(0, 5);
});

watch(input, value => {
	if (value !== query.value) query.value = '';
});

function submit(value: string) {
	const term = normalizeQuery(value);
	if (!term) return;
	input.value = query.value = term;
	revision.value++;
	add(term);
}

async function trends() {
	loading.value = true;
	error.value = false;
	try {
		tags.value = topicNames((await misskeyApiGet('hashtags/trend')).map(item => item.tag));
	} catch {
		error.value = true;
	} finally {
		loading.value = false;
	}
}

void trends();
</script>

<style lang="scss" module>
.row, .chips {
	display: flex;
	align-items: center;
	gap: 8px;
}

.grow {
	flex: 1;
	min-width: 0;
}

.advanced {
	width: 36px;
	height: 40px;
	font-size: 1.2em;
}

.tabs {
	overflow-x: auto;
	scrollbar-width: none;
	gap: 2px;

	button {
		flex: none;
		padding: 10px;
		min-height: 44px;
		border-radius: 18px;

		&[aria-pressed=true] {
			color: var(--MI_THEME-accent);
			background: var(--MI_THEME-accentedBg);
			font-weight: bold;
		}
	}
}

.panel {
	padding: 16px;

	small {
		opacity: .75;
	}
}

.chips {
	flex-wrap: wrap;

	> * {
		border-radius: 18px;
		background: var(--MI_THEME-buttonBg);
		max-width: 100%;
		box-sizing: border-box;
		padding: 8px 12px;
	}

	> span {
		padding: 0 6px 0 12px;
		gap: 0;

		button:last-child {
			padding: 10px;
		}
	}
}
</style>
