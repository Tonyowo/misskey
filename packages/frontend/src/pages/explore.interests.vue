<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel _gaps" :class="$style.panel">
	<div class="_gaps_s">
		<strong><i class="ti ti-hash" aria-hidden="true"></i> {{ labels.choose }}</strong>
		<small>{{ labels.intro }}</small>
		<MkInfo v-if="failed" warn>{{ i18n.ts._community.topicSyncError }} <button class="_textButton" @click="refresh">{{ i18n.ts.retry }}</button></MkInfo>
		<div v-else :class="$style.tags">
			<button v-for="tag in choices" :key="tag" class="_button _nowrap" :aria-pressed="topics.includes(tag)" :disabled="loading || saving" @click="toggle(tag)">
				<i :class="topics.includes(tag) ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i> {{ tag }}
			</button>
		</div>
	</div>
	<div class="_gaps_s">
		<div :class="$style.row">
			<strong>{{ labels.people }}</strong>
			<button v-if="people.length > size" class="_textButton" @click="page = (page + 1) % Math.ceil(people.length / size)">
				<i class="ti ti-refresh" aria-hidden="true"></i> {{ labels.next }}
			</button>
		</div>
		<small>{{ topics.length ? labels.why : labels.popular }}</small>
		<MkLoading v-if="busy || loading"/>
		<MkError v-else-if="error" @retry="recommend"/>
		<template v-else-if="people.length">
			<div v-for="(person, index) in people" v-show="Math.floor(index / size) === page" :key="person.id" :class="$style.row">
				<MkAvatar :user="person" :class="$style.avatar"/>
				<MkA :to="userPage(person)" :class="$style.name">
					<div class="_nowrap"><MkUserName :user="person"/></div>
					<MkAcct class="_nowrap" :user="person"/>
				</MkA>
				<MkFollowButton :user="person" full/>
			</div>
		</template>
		<small v-else>{{ labels.noPeople }}</small>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { userPage } from '@@/js/user.js';
import MkFollowButton from '@/components/MkFollowButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { topicNames } from '@/utility/community-topics.js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';

const labels = i18n.ts._communityGrowth;
const { topics, loading, saving, failed, refresh, toggle } = useTopicSubscriptions();
const trends = ref<string[]>([]);
const choices = computed(() => topicNames([...topics.value.slice(0, 6), ...trends.value, ...labels.seeds.split(' ')]).slice(0, 12));
const size = 4;
const people = shallowRef<entities.UserDetailed[]>([]);
const busy = ref(false);
const error = ref(false);
const page = ref(0);
let generation = 0;

misskeyApiGet('hashtags/trend').then(items => {
	trends.value = topicNames(items.map(item => item.tag)).slice(0, 6);
}).catch(() => { /* The starter topics are available offline. */ });

async function recommend() {
	const id = ++generation;
	busy.value = true;
	error.value = false;
	try {
		const users = await misskeyApi('users/recommendation', { limit: 16, interests: topics.value.slice(0, 20) });
		if (id !== generation) return;
		people.value = users;
		page.value = 0;
	} catch {
		if (id === generation) error.value = true;
	} finally {
		if (id === generation) busy.value = false;
	}
}

watch([loading, topics], () => {
	if (!loading.value) void recommend();
}, { immediate: true });
onUnmounted(() => { generation++; });
</script>

<style lang="scss" module>
.panel {
	padding: 16px;

	small {
		line-height: 1.6;
		opacity: .78;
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
		border-radius: 20px;
		padding: 10px 12px;
		background: var(--MI_THEME-buttonBg);
		font-size: .92em;
		max-width: 100%;

		&[aria-pressed=true] {
			background: var(--MI_THEME-accent);
			color: var(--MI_THEME-fgOnAccent);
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

.avatar {
	width: 42px;
	height: 42px;
}

.name {
	min-width: 0;
	flex: 1;
}
</style>
