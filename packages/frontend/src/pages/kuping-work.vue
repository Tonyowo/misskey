<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="[feed.bar, $style.bar]">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ work?.categoryName ? fmt.mediaProfileTitle({ name: catalogueName(work.category, work.categoryName, work.parent) }) : kp.detailTitle }}</strong>
			<div>
				<button v-if="work" class="_button" :aria-label="i18n.ts.share" @click="shareUrl(url + '/works/' + work.id)"><i class="ti ti-share" aria-hidden="true"></i></button>
				<MkA v-if="$i" to="/works/library" :aria-label="kp.library" :title="kp.library"><i class="ti ti-books" aria-hidden="true"></i></MkA>
			</div>
		</div>
	</template>
	<div ref="rootEl" :class="feed.feed">
		<MkLoading v-if="loading"/>
		<MkError v-else-if="failed" @retry="load"/>
		<section v-else-if="!work" class="_panel" :class="$style.panel">
			<p>{{ kp.missing }}</p>
			<MkA class="_link" to="/works">{{ kp.explore }}</MkA>
		</section>
		<XRatings v-else :key="work.id + review + reply" :work="work" :review="review" :reply="reply">
			<template #intro>
				<div :class="$style.intro">
					<h1>{{ work.title }}</h1>
					<small v-if="work.aliases && work.aliases !== work.title" :title="work.aliases">{{ work.aliases }}</small>
					<p v-if="metadata">{{ metadata }}</p>
					<small v-if="profile.subtitle">{{ profile.subtitle }}</small>
				</div>
			</template>
			<template #alerts>
				<XWorkAlerts v-if="$i" :key="work.id + ':' + watchlist?.has(work.tag)" :workId="work.id"/>
			</template>
			<template #description>
				<small v-if="work.nextEpisodeDate">{{ fmt.calendarPlan({ n: work.episodes + 1 }) }} · {{ work.nextEpisodeDate }}</small>
				<p v-if="work.description" :class="$style.description">
					{{ shortened && !expanded ? preview + '…' : work.description }}
					<button v-if="shortened" class="_button _link" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? kp.collapseDetails : i18n.ts.showMore }}</button>
				</p>
				<details v-if="profile.rows.length" :class="$style.team">
					<summary><i class="ti" :class="team.icon" aria-hidden="true"></i> {{ team.name }} <i class="ti ti-chevron-down" aria-hidden="true"></i></summary>
					<dl :class="$style.credits">
						<div v-for="row in profile.rows" :key="row.label">
							<dt>{{ row.label }}</dt>
							<dd>{{ row.value }}</dd>
						</div>
					</dl>
				</details>
				<div v-if="sources.length" :class="$style.sources">
					<span>{{ kp.source }}</span>
					<a v-for="url in sources" :key="url" :href="url" target="_blank" rel="noopener noreferrer" class="_link">{{ url.startsWith('https://bgm.tv/') ? 'Bangumi' : 'NeoDB' }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
				</div>
			</template>
			<XProgress v-if="$i && (game || reading)" :key="work.id" :workId="work.id" :game="game" :platforms="profile.platforms"/>
			<XEpisodes v-if="count" :key="work.id" :work="work" :count="count" :today="today"/>
			<section v-if="plans.length" class="_panel" :class="$style.panel">
				<h2><i class="ti ti-clock-play" aria-hidden="true"></i> {{ kp.episodePlans }}</h2>
				<small>{{ kp.episodeSource }}</small>
				<div :class="$style.plans">
					<div v-for="ep in plans.slice(0, allPlans ? undefined : 3)" :key="ep.n">
						<strong>{{ fmt.calendarPlan({ n: ep.n }) }}</strong>
						<time :datetime="ep.day">{{ ep.day }}</time>
					</div>
				</div>
				<small>{{ kp.lastChecked }} · <MkTime :time="work.scheduleCheckedAt"/></small>
				<button v-if="plans.length > 3" class="_textButton" :aria-expanded="allPlans" @click="allPlans = !allPlans">{{ allPlans ? kp.collapseDetails : i18n.ts.showMore }}</button>
			</section>
		</XRatings>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { catalogueName } from '@/utility/interest-directory.js';
import { mediaProfile } from './kuping-media.js';
import XProgress from './kuping-progress.vue';
import XWorkAlerts from '@/pages/kuping-alerts.vue';
import { useInterval } from '@@/js/use-interval.js';
import { computed, onActivated, onDeactivated, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import type { entities } from 'misskey-js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { watchlist } from '@/composables/use-watchlist.js';
import { episodeCount } from '@/utility/watchlist.js';
import XRatings from './kuping-ratings.vue';
import XEpisodes from './kuping-episodes.vue';
import { url } from '@@/js/config.js';
import { shareUrl } from '@/utility/share-url.js';
import feed from './community-feed.module.scss';

const props = defineProps<{ workId: string; review?: string; reply?: string }>();
const router = useRouter();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const work = shallowRef<entities.WorksShowResponse>();
const profile = computed(() => mediaProfile(work.value?.mediaInfo ?? ''));
const game = computed(() => work.value?.category === 'game');
const reading = computed(() => ['manga', 'novel', 'book'].includes(work.value?.category ?? ''));
const team = computed(() => {
	if (game.value) return { name: kp.mediaGameTeam, icon: 'ti-device-gamepad' };
	if (reading.value) return { name: kp.mediaBookTeam, icon: 'ti-writing' };
	if (work.value?.category === 'anime') return { name: kp.mediaAnimeTeam, icon: 'ti-palette' };
	return { name: kp.mediaScreenTeam, icon: 'ti-movie' };
});
const expanded = ref(false);
const allPlans = ref(false);
const currentDay = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const today = ref(currentDay());
const plans = computed(() => work.value?.schedule?.filter(ep => ep.day >= today.value) ?? []);
const preview = computed(() => Array.from(work.value?.description ?? '').slice(0, 96).join(''));
const shortened = computed(() => preview.value.length < (work.value?.description.length ?? 0));
const sources = computed(() => work.value ? [...new Set([...(work.value.sourceUrl ? [work.value.sourceUrl] : []), ...(work.value.linkedSources ?? [])])] : []);
const count = computed(() => work.value ? episodeCount(work.value) : 0);
const metadata = computed(() => {
	const item = work.value;
	if (!item) return '';
	return [item.releaseDate || item.year, ...profile.value.summary, item.total && count.value ? fmt.episodes({ n: item.total }) : ''].filter(Boolean).join(' · ');
});
const loading = ref(true);
const failed = ref(false);
let request: AbortController | undefined;

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace('/works');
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
		if (request === current) {
			request = undefined;
			loading.value = false;
		}
	}
}

watch(() => props.workId, load, { immediate: true });
useReadingPosition(useTemplateRef('rootEl'), () => props.review || props.reply ? undefined : props.workId);
let active = true;

async function refreshPlans() {
	today.value = currentDay();
	const current = work.value;
	if (!current || !['anime', 'tv'].includes(current.category)) return;
	const refresh = new AbortController();
	request = refresh;
	const timeout = window.setTimeout(() => refresh.abort(), 15000);
	try {
		const latest = await misskeyApi('works/show', { workId: props.workId }, undefined, refresh.signal);
		if (request === refresh && active && work.value === current) work.value = latest;
	} catch {
		// Keep the last verified dates while offline.
	} finally {
		window.clearTimeout(timeout);
		if (request === refresh) request = undefined;
	}
}

function cancelLoad() {
	request?.abort();
	request = undefined;
}

onDeactivated(() => {
	active = false;
	cancelLoad();
});
onActivated(() => {
	if (!active) {
		active = true;
		if (loading.value) void load();
		else void refreshPlans();
	}
});
useInterval(() => {
	if (active && !window.document.hidden && currentDay() !== today.value) void refreshPlans();
}, 60000, { immediate: false, afterMounted: true });
onUnmounted(cancelLoad);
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
.credits {
	margin: 0;
	> div { display: grid; grid-template-columns: minmax(68px, 18%) 1fr; align-items: baseline; gap: 12px; padding: 12px 0; line-height: 1.6; }
	> div + div { border-top: 1px solid var(--MI_THEME-divider); }
	> div:last-child { padding-bottom: 0; }
	dt { color: var(--home-muted, var(--MI_THEME-fg)); font-size: 13px; }
	dd { margin: 0; font-size: 14px; font-weight: 500; }
}
.description {
	white-space: pre-line;
	margin: 10px 0 0;
	font-size: .95rem;
	line-height: 1.8;
	button { padding: 4px; font-size: .93em; }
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
.bar.bar {
	grid-template-columns: 88px 1fr 88px;
	> button { width: 48px; }
	> div { display: flex; justify-content: end; }
	> div > * { display: grid; place-items: center; width: 44px; height: 44px; font-size: 18px; }
}
.intro {
	display: grid;
	gap: 6px;
	h1 { line-height: 1.35; }
	small { line-height: 1.5; }
	p { font-size: 14px; margin: 5px 0 0; }
}
.sources {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0 10px;
	font-size: 13px;
	color: var(--home-muted, var(--MI_THEME-fg));
	margin: 0 0 -6px;
	a { display: inline-flex; align-items: center; min-height: 36px; gap: 4px; }
}
.team {
	border-top: 1px solid var(--MI_THEME-divider);
	margin-top: 12px;
	summary {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 42px;
		font-size: 14px;
		font-weight: 600;
		i { color: var(--MI_THEME-accent); }
		i:last-child { margin-inline-start: auto; }
		&::-webkit-details-marker { display: none; }
	}
	&[open] summary i:last-child { transform: rotate(180deg); }
}
@media (max-width: 600px) {
	.panel { padding: 15px; }
	.intro {
		gap: 4px;
		h1 { font-size: 18px; }
		p { font-size: 13px; }
		small { font-size: 12px; }
	}
	.sources { gap: 0 7px; font-size: 12px; }
}
</style>
