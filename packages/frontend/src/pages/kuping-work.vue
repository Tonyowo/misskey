<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="feed.bar">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ hub.work }}</strong>
			<MkA to="/works" :aria-label="kp.name"><i class="ti ti-star" aria-hidden="true"></i></MkA>
		</div>
	</template>
	<div :class="feed.feed">
		<MkLoading v-if="loading"/>
		<MkError v-else-if="failed" @retry="load"/>
		<section v-else-if="!work" class="_panel" :class="$style.panel">
			<p>{{ kp.missing }}</p>
			<MkA class="_link" to="/works">{{ kp.explore }}</MkA>
		</section>
		<XRatings v-else :key="work.id + review + reply" :work="work" :review="review" :reply="reply">
			<template #intro>
				<div :class="$style.intro">
					<XCover :work="work"/>
					<div>
						<h1>{{ work.title }}</h1>
						<small v-if="work.aliases">{{ work.aliases }}</small>
						<p>{{ [work.releaseDate || work.year || '', work.categoryName, work.mediaInfo, work.total && (serial || work.episodes) ? fmt.episodes({ n: work.total }) : ''].filter(Boolean).join(' · ') }}</p>
						<MkA :class="$style.button" :to="topicPath(work.tag)"><i class="ti ti-message-circle" aria-hidden="true"></i> {{ kp.discussion }}</MkA>
					</div>
				</div>
			</template>
			<template #description>
				<small v-if="work.nextEpisodeDate">{{ fmt.calendarPlan({ n: work.episodes + 1 }) }} · {{ work.nextEpisodeDate }}</small>
				<XWorkAlerts v-if="$i" :key="work.id + ':' + watchlist?.has(work.tag)" :workId="work.id"/>
				<p v-if="work.description" :class="$style.description">
					{{ shortened && !expanded ? preview + '…' : work.description }}
					<button v-if="shortened" class="_button _link" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? i18n.ts.showLess : i18n.ts.showMore }}</button>
				</p>
				<div v-if="sources.length" class="_buttons">
					<span>{{ kp.source }}</span>
					<a v-for="url in sources" :key="url" :href="url" target="_blank" rel="noopener noreferrer" class="_link">{{ url.startsWith('https://bgm.tv/') ? 'Bangumi' : 'NeoDB' }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
				</div>
			</template>
			<XEssays :key="work.id" :work="work"/>
			<section v-if="plans.length" class="_panel" :class="$style.panel">
				<h2><i class="ti ti-calendar-event" aria-hidden="true"></i> {{ kp.episodePlans }}</h2>
				<small>{{ kp.episodeSource }}</small>
				<div :class="$style.plans">
					<div v-for="ep in plans.slice(0, allPlans ? undefined : 3)" :key="ep.n">
						<strong>{{ fmt.calendarPlan({ n: ep.n }) }}</strong>
						<time :datetime="ep.day">{{ ep.day }}</time>
					</div>
				</div>
				<small>{{ kp.lastChecked }} · <MkTime :time="work.scheduleCheckedAt"/></small>
				<button v-if="plans.length > 3" class="_textButton" :aria-expanded="allPlans" @click="allPlans = !allPlans">{{ allPlans ? i18n.ts.showLess : i18n.ts.showMore }}</button>
			</section>
			<section v-if="work.episodes" class="_panel" :class="$style.panel">
				<h2><i class="ti ti-calendar-event" aria-hidden="true"></i> {{ i18n.ts._watchlist.discuss }}</h2>
				<div :class="$style.episodes">
					<MkA v-for="n in episodes" :key="n" :to="topicPath(episodeTag(work.tag, n))" :aria-label="i18n.tsx._watchlist.episode({ n })" :aria-current="watched === n ? 'step' : undefined">{{ n }}</MkA>
				</div>
				<XProgress :key="work.tag" :tag="work.tag" :total="work.episodes" :category="work.parent || work.category"/>
			</section>
			<section v-if="work.characters.length" class="_panel" :class="$style.panel">
				<h2><i class="ti ti-user" aria-hidden="true"></i> {{ hub.character }}</h2>
				<div class="_buttons">
					<MkA v-for="name in work.characters" :key="name" :class="$style.button" :to="topicPath(work.tag + '_' + name)">{{ name }}</MkA>
				</div>
			</section>
		</XRatings>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import XEssays from './kuping-essays.vue';
import XWorkAlerts from '@/pages/kuping-alerts.vue';
import { useInterval } from '@@/js/use-interval.js';
import { computed, onActivated, onDeactivated, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { watchlist } from '@/composables/use-watchlist.js';
import { episodeTag } from '@/utility/watchlist.js';
import { topicPath } from '@/utility/community-topics.js';
import XRatings from './kuping-ratings.vue';
import XProgress from './watch-progress.vue';
import XCover from './kuping-cover.vue';
import feed from './community-feed.module.scss';

const props = defineProps<{ workId: string; review?: string; reply?: string }>();
const router = useRouter();
const hub = i18n.ts._communityWorks;
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const work = shallowRef<entities.WorksShowResponse>();
const expanded = ref(false);
const allPlans = ref(false);
const currentDay = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const today = ref(currentDay());
const plans = computed(() => work.value?.schedule.filter(ep => ep.day >= today.value) ?? []);
const preview = computed(() => Array.from(work.value?.description ?? '').slice(0, 160).join(''));
const shortened = computed(() => preview.value.length < (work.value?.description.length ?? 0));
const sources = computed(() => work.value ? [...(work.value.sourceUrl ? [work.value.sourceUrl] : []), ...(work.value.linkedSources ?? [])] : []);
const watched = computed(() => work.value ? watchlist.value?.get(work.value.tag)?.watched ?? 0 : 0);
const serial = computed(() => !['book', 'music', 'manga', 'novel', 'game'].includes(work.value?.category ?? ''));
const episodes = computed(() => {
	const count = work.value?.episodes ?? 0;
	const start = Math.max(1, Math.min(count - 11, watched.value - 2));
	return Array.from({ length: Math.min(12, count) }, (_, i) => start + i);
});
const loading = ref(true);
const failed = ref(false);
let request: AbortController | undefined;

function back() {
	if (router === mainRouter && window.history.length > 1) window.history.back();
	else router.push('/works');
}

async function load() {
	request?.abort();
	const current = new AbortController();
	request = current;
	const timeout = window.setTimeout(() => current.abort(), 15000);
	loading.value = true;
	failed.value = false;
	expanded.value = false;
	allPlans.value = false;
	work.value = undefined;
	try {
		const result = await misskeyApi('works/show', { workId: props.workId }, undefined, current.signal);
		if (!current.signal.aborted) work.value = result;
	} catch (err) {
		if (request === current) failed.value = !err || typeof err !== 'object' || !('code' in err) || !['NO_SUCH_WORK', 'INVALID_PARAM'].includes(String(err.code));
	} finally {
		window.clearTimeout(timeout);
		if (request === current) loading.value = false;
	}
}

watch(() => props.workId, load, { immediate: true });
let active = true;

async function refreshPlans() {
	today.value = currentDay();
	const current = work.value;
	if (!current || current.category !== 'anime') return;
	try {
		const latest = await misskeyApi('works/show', { workId: props.workId }, undefined, AbortSignal.timeout(15000));
		if (active && work.value === current) work.value = latest;
	} catch {
		// Keep the last verified dates while offline.
	}
}

onDeactivated(() => { active = false; });
onActivated(() => {
	if (!active) {
		active = true;
		void refreshPlans();
	}
});
useInterval(() => {
	if (active && !window.document.hidden && currentDay() !== today.value) void refreshPlans();
}, 60000, { immediate: false, afterMounted: true });
onUnmounted(() => {
	request?.abort();
	request = undefined;
});
definePage(() => ({ title: work.value?.title ?? kp.name, icon: 'ti ti-star' }));
</script>

<style lang="scss" module>
.panel { padding: 21px; }
.panel, .intro {
	overflow-wrap: anywhere;
	h1 { margin: 0; font-size: 1.6rem; }
	h2 { margin: 0 0 12px; font-size: 1.15rem; }
	i { color: var(--MI_THEME-accent); }
	p { line-height: 1.75; }
}
.description {
	white-space: pre-line;
	margin-bottom: 10px;
	button { min-height: 36px; padding-inline: 6px; }
}
.intro small { color: var(--home-muted, var(--MI_THEME-fg)); }
.plans {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(136px, 1fr));
	gap: 8px;
	margin-block: 12px;
	> div { padding: 12px; background: var(--MI_THEME-bg); border-radius: 12px; }
	strong { color: var(--MI_THEME-accent); }
	time { display: block; font-size: 14px; margin-top: 6px; }
	+ small { margin-right: 12px; }
}
.episodes {
	display: flex;
	gap: 8px;
	overflow-x: auto;
	scrollbar-width: thin;
	a {
		background: var(--MI_THEME-bg);
		padding-inline: 6px;
		border-radius: 9px;
		min-width: 32px;
		min-height: 42px;
		display: grid;
		place-items: center;
		&[aria-current], &:hover { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); }
	}
}
.intro { display: grid; grid-template-columns: 143px minmax(0, 1fr); gap: 24px; align-items: center; }
.button {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-height: 38px;
	border-radius: 22px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	padding: 0 16px;
	gap: 6px;
}
@media (max-width: 600px) {
	.panel { padding: 15px; }
	.intro { h1 { font-size: 18px; } grid-template-columns: 31% minmax(0, 1fr); gap: 14px; p { margin: 8px 0; font-size: 13px; } }
}
</style>
