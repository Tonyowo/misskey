<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<form :class="$style.search" role="search" @submit.prevent="submit">
		<i class="ti ti-search" aria-hidden="true"></i>
		<input v-model="query" type="search" maxlength="120" :aria-label="kp.search" :placeholder="kp.search"/>
	</form>
	<section v-if="$i" class="_panel" :class="$style.panel">
		<MkA to="/works/library" :class="$style.heading"><i class="ti ti-books" aria-hidden="true"></i><strong>{{ kp.library }}</strong><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA to="/works/calendar" :class="$style.heading"><i class="ti ti-calendar-event" aria-hidden="true"></i><strong>{{ kp.calendarTitle }}</strong><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA to="/explore#subscriptions" :class="$style.heading">
			<i class="ti ti-books" aria-hidden="true"></i>
			<strong>{{ kp.track }}</strong>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<MkError v-if="watchFailed" @retry="refreshProgress"/>
		<MkLoading v-else-if="!watchlist"/>
		<template v-else>
			<MkA v-for="work in tracking" :key="work.tag" :class="$style.item" :to="topicPath(work.tag)">
				<XCover :work="{ cover: work.cover ?? '' }"/>
				<div>
					<strong class="_nowrap">{{ work.title || work.tag }}</strong>
					<small>{{ work.categoryName }} · {{ i18n.tsx._kuping.progress({ n: work.watched }) }}</small>
					<progress :aria-label="work.title || work.tag" :value="work.watched" :max="work.episodes"></progress>
				</div>
			</MkA>
			<MkA v-if="!tracking.length" class="_link" to="/works">{{ kp.explore }}</MkA>
		</template>
	</section>
	<section class="_panel" :class="$style.panel">
		<MkA to="/works" :class="$style.heading"><i class="ti ti-star" aria-hidden="true"></i><strong>{{ kp.name }}</strong></MkA>
		<MkA v-if="$i" to="/works/peers">{{ kp.peersTitle }}</MkA>
		<MkA to="/works/awards">{{ kp.awards }}</MkA>
		<MkA to="/works/ranking">{{ kp.ranking }}</MkA>
		<MkA v-if="featured" to="/works?featured=1">{{ kp.featured }}</MkA>
		<MkA to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { useRouter } from '@/router.js';
import { watchlist, watchFailed, refreshProgress } from '@/composables/use-watchlist.js';
import { topicPath } from '@/utility/community-topics.js';
import { workTags } from '@/utility/interest-directory.js';
import XCover from './kuping-cover.vue';

const kp = i18n.ts._kuping;
const router = useRouter();
const query = ref('');
const works = computed(() => instance.interestCategories?.flatMap(row => (row.works ?? []).map(work => ({ ...work, categoryName: row.name }))) ?? []);
const featured = computed(() => works.value.some(work => work.featured));
const tracking = computed(() => works.value.flatMap(work => {
	const progress = watchlist.value?.get(workTags(work)[0]);
	return progress && work.episodes ? [{ ...work, watched: progress.watched }] : [];
}).slice(0, 5));

function submit() {
	if (query.value.trim()) router.push('/works', { query: { q: query.value.trim() } });
}

if ($i) refreshProgress();
</script>

<style lang="scss" module>
.search {
	display: flex;
	align-items: center;
	background: var(--MI_THEME-panel);
	min-height: 45px;
	padding: 0 18px;
	gap: 9px;
	border-radius: 25px;
	i { font-size: 18px; }
	input { flex: 1; min-width: 0; color: inherit; border: 0; background: transparent; font-size: 13px; }
}
.panel {
	display: flex;
	flex-direction: column;
	padding: 20px;
	gap: 16px;
}
.heading, .item {
	display: flex;
	align-items: center;
	gap: 10px;
	i { color: var(--MI_THEME-accent); font-size: 19px; }
	strong { flex: 1; display: block; }
}
.item {
	> :first-child { width: 42px; flex: none; }
	> div:last-child { flex: 1; min-width: 0; }
	progress { width: 100%; display: block; height: 6px; margin-top: 6px; accent-color: var(--MI_THEME-accent); }
}
</style>
