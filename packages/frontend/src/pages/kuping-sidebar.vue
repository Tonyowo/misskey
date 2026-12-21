<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<form v-if="path !== '/works'" :class="$style.search" role="search" @submit.prevent="submit">
		<i class="ti ti-search" aria-hidden="true"></i>
		<input v-model="query" type="search" maxlength="120" :aria-label="kp.search" :placeholder="kp.search"/>
	</form>
	<section v-if="score && path === '/works/:workId' && router.currentRef.value.props.get('workId') === score.id" class="_panel" :class="$style.panel">
		<div :class="$style.heading"><i class="ti ti-chart-bar" aria-hidden="true"></i><strong>{{ kp.histogram }}</strong></div>
		<XDistribution v-if="score.count" :ratings="score"/>
		<div v-else :class="$style.emptyScore">
			<i class="ti ti-chart-bar" aria-hidden="true"></i>
			<small>{{ kp.noScore }}</small>
		</div>
	</section>
	<section v-if="path === '/works/ranking'" class="_panel" :class="$style.panel">
		<div :class="$style.heading"><i class="ti ti-podium" aria-hidden="true"></i><strong>{{ kp.ranking }}</strong></div>
		<MkA v-for="row in boards" :key="row.id" :to="rankingPath(row.id)" :class="$style.heading">
			<i class="ti" :class="row.icon" aria-hidden="true"></i>{{ row.label }}
		</MkA>
	</section>
	<section v-if="$i" class="_panel" :class="$style.panel">
		<MkA v-if="path !== '/works/library'" to="/works/library" :class="$style.heading"><i class="ti ti-books" aria-hidden="true"></i><strong>{{ kp.library }}</strong><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA v-if="stats" to="/works/library" :class="$style.stats">
			<span v-for="(label, key) in labels" :key="key"><strong>{{ stats[key] }}</strong>{{ label }}</span>
		</MkA>
		<MkA v-if="path !== '/works/calendar'" to="/works/calendar" :class="$style.heading"><i class="ti ti-calendar-event" aria-hidden="true"></i><strong>{{ kp.calendarTitle }}</strong><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA v-if="tracking.length" to="/explore#subscriptions" :class="$style.heading">
			<i class="ti ti-rss" aria-hidden="true"></i>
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
		</template>
	</section>
	<section v-if="ranked.length" class="_panel" :class="$style.panel">
		<MkA :to="rankingPath()" :class="$style.heading"><i class="ti ti-podium" aria-hidden="true"></i><strong>{{ kp.topRated }}</strong><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA v-for="({ work }, index) in ranked" :key="work.id" :to="'/works/' + work.id" :class="$style.ranked">
			<b>{{ index + 1 }}</b>
			<XCover :work="work"/>
			<div><strong class="_nowrap">{{ work.title }}</strong><small>{{ i18n.tsx._kuping.voters({ n: work.count }) }}</small></div>
			<b>★ {{ work.average.toFixed(1) }}</b>
		</MkA>
	</section>
	<section class="_panel" :class="$style.panel">
		<MkA v-if="path !== '/works'" to="/works" :class="$style.heading"><i class="ti ti-star" aria-hidden="true"></i><strong>{{ kp.name }}</strong></MkA>
		<MkA v-if="$i && path !== '/works/peers'" to="/works/peers" :class="$style.heading"><i class="ti ti-user-heart" aria-hidden="true"></i>{{ kp.peersTitle }}</MkA>
		<MkA v-if="path !== '/works/awards'" to="/works/awards" :class="$style.heading"><i class="ti ti-trophy" aria-hidden="true"></i>{{ kp.awards }}</MkA>
		<MkA v-if="path !== '/works/ranking' && !ranked.length" :to="rankingPath()" :class="$style.heading"><i class="ti ti-podium" aria-hidden="true"></i>{{ kp.ranking }}</MkA>
		<MkA v-if="featured && !router.currentRef.value.props.get('featured')" to="/works?featured=1" :class="$style.heading"><i class="ti ti-sparkles" aria-hidden="true"></i>{{ kp.featured }}</MkA>
		<MkA to="/explore#topics" :class="$style.heading"><i class="ti ti-hash" aria-hidden="true"></i>{{ i18n.ts._community.findTopics }}</MkA>
	</section>
</div>
</template>

<script lang="ts" setup>
import type { entities } from 'misskey-js';
import { inject, computed, ref, shallowRef, watch } from 'vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { useRouter } from '@/router.js';
import { watchlist, watchFailed, refreshProgress } from '@/composables/use-watchlist.js';
import { topicPath } from '@/utility/community-topics.js';
import { catalogueCategories, workTags } from '@/utility/interest-directory.js';
import { sidebarScoreKey } from '@/composables/work-score.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import XDistribution from './kuping-distribution.vue';
import XCover from './kuping-cover.vue';

const kp = i18n.ts._kuping;
const router = useRouter();
const query = ref('');
const score = inject(sidebarScoreKey, null);
const path = computed(() => router.currentRoute.value.path);
const boards = [
	{ id: 'hot', label: kp.hotRank, icon: 'ti-flame' },
	{ id: 'month', label: kp.monthRank, icon: 'ti-calendar-month' },
	{ id: 'year', label: kp.yearRank, icon: 'ti-award' },
];
const labels = { want: kp.planned, doing: kp.activeShelf, done: kp.completed, rated: kp.rated };
const stats = shallowRef<Pick<entities.WorksLibraryResponse, keyof typeof labels>>();
const ranked = shallowRef<entities.WorksRankingResponse['items']>([]);

const category = computed(() => {
	const props = router.currentRef.value.props;
	const id = props.get(path.value === '/works' ? 'initialCategory' : 'category');
	return catalogueCategories(instance.interestCategories ?? []).find(row => row.id === id)?.id;
});

function rankingPath(board?: string) {
	const params = new URLSearchParams();
	if (board) params.set('board', board);
	if (category.value) params.set('category', category.value);
	return '/works/ranking' + (params.size ? '?' + params : '');
}

watch(path, (page, _, onCleanup) => {
	stats.value = undefined;
	if (page !== '/works' && page !== '/works/ranking') return;
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), 12000);
	onCleanup(() => {
		window.clearTimeout(timer);
		controller.abort();
	});
	if ($i) {
		misskeyApi('works/library', {}, undefined, controller.signal).then(({ want, doing, done, rated }) => {
			if (!controller.signal.aborted) stats.value = { want, doing, done, rated };
		}).catch(() => { /* Keep the library link on failure. */ });
	}
}, { immediate: true });

watch([path, category], ([page, id], _, onCleanup) => {
	ranked.value = [];
	if (page !== '/works') return;
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), 12000);
	onCleanup(() => {
		window.clearTimeout(timer);
		controller.abort();
	});
	misskeyApi('works/ranking', { board: 'top', category: id }, undefined, controller.signal).then(({ items }) => {
		if (!controller.signal.aborted) ranked.value = items.slice(0, 5);
	}).catch(() => { /* Keep the ranking link on failure. */ }).finally(() => window.clearTimeout(timer));
}, { immediate: true });

const works = computed(() => catalogueCategories(instance.interestCategories ?? []).flatMap(row => (row.works ?? []).map(work => ({ ...work, categoryName: row.name }))));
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
.stats {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	padding: 6px 0 16px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	text-align: center;
	font-size: 12px;
	span + span { border-inline-start: 1px solid var(--MI_THEME-divider); }
	strong { display: block; font-size: 20px; margin-bottom: 4px; }
}
.ranked {
	display: grid;
	align-items: center;
	grid-template-columns: 14px 38px minmax(0, 1fr) auto;
	gap: 8px;
	font-size: 14px;
	strong { display: block; margin-bottom: 4px; }
	small { color: var(--home-muted, var(--MI_THEME-fg)); }
	b { color: var(--MI_THEME-accent); }
	b:last-child { color: var(--MI_THEME-warn); white-space: nowrap; }
}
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
	padding: 14px 18px;
	gap: 8px;
	box-shadow: var(--home-shadow);
}
.emptyScore {
	display: grid;
	justify-items: center;
	gap: 8px;
	padding: 8px 0 4px;
	color: var(--MI_THEME-fgTransparent);
	i { font-size: 28px; color: var(--MI_THEME-accent); opacity: .72; }
}
.heading { min-height: 36px; }
.panel a:hover { color: var(--MI_THEME-accent); }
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
