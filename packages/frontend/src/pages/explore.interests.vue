<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel _gaps" :class="[$style.panel, { [$style.wizard]: step }]">
	<div v-if="step !== 'people'" :class="step ? $style.picker : '_gaps_s'">
		<strong v-if="!step"><i class="ti ti-hash" aria-hidden="true"></i> {{ labels.choose }}</strong>
		<small>{{ step ? setup.pickTopics : labels.intro }}</small>
		<MkInput v-if="searchable" v-model="input" type="search" :placeholder="i18n.ts._community.topicsSearch" :ariaLabel="i18n.ts._community.topicsSearch">
			<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
		</MkInput>
		<MkInfo v-if="failed" warn>{{ i18n.ts._community.topicSyncError }} <button class="_textButton" @click="refresh">{{ i18n.ts.retry }}</button></MkInfo>
		<small v-else-if="input.trim() && !term" role="status">{{ i18n.ts._community.invalidTopic }}</small>
		<MkLoading v-else-if="searching"/>
		<MkError v-else-if="searchError" @retry="retry++"/>
		<small v-else-if="term && !choices.length" role="status">{{ i18n.ts._communitySearch.empty }}</small>
		<div v-else :class="[$style.tags, { [$style.categories]: step && !input.trim() }]">
			<button v-for="{ id, tag, label } in choices" :key="id" class="_button _nowrap" :aria-pressed="topics.includes(tag)" :disabled="loading || saving" @click="toggle(tag)">
				<i v-if="!step" :class="topics.includes(tag) ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i> {{ label }}
			</button>
		</div>
		<template v-if="step && !input.trim() && !failed && suggestions.length">
			<strong>{{ works.length && suggestions.every(tag => works.includes(tag)) ? setup.chooseWorks : setup.otherTopics }}</strong>
			<div :class="$style.tags">
				<button v-for="tag in suggestions" :key="tag" type="button" class="_button _nowrap" :aria-pressed="topics.includes(tag)" :disabled="loading || saving" @click="toggle(tag)">{{ tag }}</button>
			</div>
		</template>
	</div>
	<div v-if="step !== 'topics'" :class="step ? $style.people : '_gaps_s'">
		<div v-if="!step" :class="$style.row">
			<strong>{{ labels.people }}</strong>
			<button v-if="people.length > size" class="_textButton" @click="page = (page + 1) % Math.ceil(people.length / size)">
				<i class="ti ti-refresh" aria-hidden="true"></i> {{ labels.next }}
			</button>
		</div>
		<small>{{ topics.length && people.length && !people.some(item => item.tag) ? labels.noMatches : step ? setup.meetHint : topics.length ? labels.why : labels.popular }}</small>
		<MkLoading v-if="busy || loading"/>
		<MkError v-else-if="error" @retry="recommend"/>
		<div v-else-if="people.length">
			<MkCreatorRow v-for="(item, index) in people" v-show="Math.floor(index / size) === page" :key="item.user.id + (item.note?.id ?? '')" :item="item"/>
		</div>
		<small v-else>{{ labels.noPeople }}</small>
		<button v-if="step && people.length > size" type="button" class="_textButton" :class="$style.next" :aria-label="labels.next" :title="labels.next" @click="page = (page + 1) % Math.ceil(people.length / size)">
			<i class="ti ti-refresh" aria-hidden="true"></i>
		</button>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import MkCreatorRow from '@/components/MkCreatorRow.vue';
import { useCreatorSuggestions } from '@/composables/use-creator-suggestions.js';
import MkInput from '@/components/MkInput.vue';
import MkInfo from '@/components/MkInfo.vue';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { instance } from '@/instance.js';
import { catalogueCategories, starterCategories } from '@/utility/interest-directory.js';
import { eventTopic, seasonCategories } from '@/utility/community-growth.js';
import { topicName, topicNames } from '@/utility/community-topics.js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ searchable?: boolean; step?: 'topics' | 'people' }>();

const emit = defineEmits<{ selection: [topic: string | undefined, saving: boolean] }>();
const labels = i18n.ts._communityGrowth;
const setup = i18n.ts._communityLayout;
const { topics, loading, saving, failed, refresh, toggle } = useTopicSubscriptions();
watch([topics, saving], () => emit('selection', topics.value[0], saving.value));
const trends = ref<string[]>([]);
const input = ref('');
watch(() => props.searchable, () => { input.value = ''; });
const term = computed(() => topicName(input.value));
const matches = ref<string[]>([]);
const searching = ref(false);
const searchError = ref(false);
const retry = ref(0);

watch([term, retry], ([tag], _, onCleanup) => {
	matches.value = [];
	searchError.value = false;
	searching.value = !!tag;
	if (!tag) return;
	const controller = new AbortController();
	const timer = window.setTimeout(async () => {
		try {
			const items = await misskeyApi('hashtags/search', { query: tag, limit: 12 }, undefined, controller.signal);
			if (!controller.signal.aborted) matches.value = topicNames([...starterTopics.value.filter(name => name === tag), ...items]);
		} catch {
			if (!controller.signal.aborted) searchError.value = true;
		} finally {
			if (!controller.signal.aborted) searching.value = false;
		}
	}, 250);
	onCleanup(() => {
		window.clearTimeout(timer);
		controller.abort();
	});
});

const directory = instance.interestCategories ?? starterCategories();
const onboarding = catalogueCategories(directory);
const categoryChoices = (props.step ? onboarding : directory.filter(item => !item.parent)).flatMap(item => {
	const tag = topicName(item.topics[0] ?? item.keywords[0] ?? item.name);
	return tag ? [{ id: item.id, tag, label: props.step || item.name.toLowerCase() === tag ? item.name : item.name + ' #' + tag }] : [];
});
const categories = categoryChoices.map(item => item.tag);
const starterTopics = computed(() => topicNames([...topics.value.slice(0, 6), ...trends.value, ...categories]).slice(0, 12));
const configured = topicNames(onboarding.flatMap(item => item.works?.map(work => work.tag) ?? []));
const works = ref(configured);
const suggestions = computed(() => {
	const extras = works.value.length ? works.value : starterTopics.value;
	const suggested = extras.filter(tag => !categories.includes(tag)).slice(0, 3);
	return topicNames([...suggested, ...topics.value]).filter(tag => !categories.includes(tag));
});
const choices = computed(() => {
	if (!term.value && props.step) return categoryChoices;
	return (term.value ? matches.value : starterTopics.value).map(tag => ({ id: tag, tag, label: tag }));
});
const size = props.step ? 3 : 4;
const { people, busy, error, recommend } = useCreatorSuggestions(() => props.step === 'topics' || loading.value ? null : topics.value);
const page = ref(0);
watch(people, list => { if (page.value * size >= list.length) page.value = 0; });

if (props.step !== 'people') {
	misskeyApiGet('hashtags/trend').then(items => {
		trends.value = topicNames(items.map(item => item.tag)).slice(0, 6);
	}).catch(() => { /* The starter topics are available offline. */ });
}

if (props.step === 'topics') {
	// Supplement the curated catalog with active public events.
	misskeyApi('announcements', { communityEvents: true, isActive: true, limit: 50 }).then(events => {
		works.value = topicNames([...configured, ...events.filter(item => !item.forYou &&
			seasonCategories.some(kind => kind.key !== 'art' && item.title.startsWith(kind.prefix)))
			.map(item => eventTopic(item.text, item.eventTarget))]).filter(tag => !categories.includes(tag));
	}).catch(() => { /* Fall back to other community topics. */ });
}

</script>

<style lang="scss" module>
.panel {
	padding: 16px;

	small {
		line-height: 1.6;
		color: var(--MI_THEME-muted);
		font-size: .93rem;
	}

	strong i {
		color: var(--MI_THEME-accent);
	}
}

.tags {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;

	button {
		min-height: 44px;
		border-radius: 22px;
		padding: 10px 12px;
		background: var(--MI_THEME-buttonBg);
		font-size: .92em;
		max-width: 100%;

		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			box-shadow: inset 0 0 0 1px var(--MI_THEME-accent);
		}
	}
}

.row {
	display: flex;
	align-items: center;
	gap: 12px;
	justify-content: space-between;
	min-height: 36px;

	& + .row {
		border-top: 1px solid var(--MI_THEME-divider);
		padding-top: 10px;
	}
}

.wizard {
	padding: 0;
	border-radius: 0;
	overflow: visible;
	box-shadow: none;

	small {
		display: block;
		text-align: center;
		line-height: 1.8;
		padding-block: var(--MI-authHintGap);
	}

	.tags {
		padding-block: 8px;
		gap: 9px;

		button {
			background: var(--MI_THEME-bg);
			font-size: 1rem;
			font-weight: 500;
			line-height: 1.55;
			min-height: 38px;
			padding: 8px 12px;

			&[aria-pressed=true] {
				background: var(--MI_THEME-accentedBg);
				box-shadow: inset 0 0 0 1px var(--MI_THEME-brand, var(--MI_THEME-accent));
			}

			@media (max-width: 600px) {
				padding: 8px 10px;
				min-height: 36px;
				font-size: .93rem;
			}
		}
	}
}

.wizard .categories {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 70px), 1fr));

	button {
		min-height: 44px;
		padding-inline: 4px;
	}
}

.picker > strong {
	display: block;
	line-height: 30px;
	margin-top: 7px;
}

.people {
	position: relative;
}

.next {
	position: absolute;
	right: -8px;
	top: 0;
	min-height: 40px;
	min-width: 40px;
}

.people:has(.next) small {
	padding-inline: 28px;
}
</style>
