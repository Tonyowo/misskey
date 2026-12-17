<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="[feed.bar, $style.header]">
			<MkA v-if="featured || query || category" to="/works" :aria-label="kp.name"><i class="ti ti-arrow-left" aria-hidden="true"></i></MkA>
			<i v-else class="ti ti-star" aria-hidden="true"></i>
			<strong>{{ featured ? kp.featured : kp.name }}</strong>
			<div :class="$style.tools">
				<MkA v-if="$i" to="/works/calendar" :aria-label="kp.calendarTitle"><i class="ti ti-calendar-event" aria-hidden="true"></i></MkA>
				<MkA v-if="$i" to="/works/library" :aria-label="kp.library"><i class="ti ti-books" aria-hidden="true"></i></MkA>
				<button class="_button" :aria-label="i18n.ts.search" :aria-expanded="searchOpen" @click="toggleSearch"><i class="ti ti-search" aria-hidden="true"></i></button>
			</div>
		</div>
		<div v-if="searchOpen" :class="$style.search">
			<input ref="input" v-model="text" type="search" maxlength="120" :aria-label="kp.search" :placeholder="kp.search"/>
		</div>
		<div role="group" :aria-label="kp.all" :class="[feed.tabs, $style.tabs]">
			<button class="_button" :aria-pressed="!category" @click="category = ''">{{ i18n.ts.all }}</button>
			<button v-for="row in categories" :key="row.id" class="_button" :aria-pressed="category === row.id" @click="category = row.id">{{ row.name }}</button>
		</div>
	</template>
	<div ref="rootEl" :class="feed.feed">
		<MkA v-if="!featured && !category && !text.trim()" to="/works/awards" :class="$style.awards">
			<strong>{{ kp.awardTitle }}</strong>
			<span>{{ kp.awardLead }} <i class="ti ti-chevron-right" aria-hidden="true"></i></span>
		</MkA>
		<XWorkAlerts v-if="$i && !featured && !category && !text.trim()"/>
		<XRecommendations v-if="$i && !featured && !category && !text.trim()" :hotIds="discovery?.hot.map(work => work.id) ?? []"/>
		<section v-if="discovery?.hot.length" class="_panel" :class="$style.section">
			<div :class="$style.heading">
				<h2><i class="ti ti-flame" aria-hidden="true"></i> {{ kp.hotWeek }}</h2>
				<MkA :to="hotPath" class="_link">{{ kp.ranking }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			</div>
			<div :class="[$style.grid, $style.hot]">
				<MkA v-for="work in discovery.hot" :key="work.id" :data-scroll-anchor="'hot-' + work.id" :to="'/works/' + work.id" :class="$style.tile">
					<XCover :work="work"/>
					<strong class="_nowrap" :title="work.title">{{ work.title }}</strong>
					<small><b v-if="work.count" :title="fmt.voters({ n: work.count })">★ {{ work.average.toFixed(1) }}</b> {{ work.categoryName }}</small>
				</MkA>
			</div>
			<small :class="$style.rule">{{ kp.hotRule }}</small>
		</section>
		<MkA v-if="!featured && !category && !text && picks.length" to="/works?featured=1" :class="$style.hero">
			<svg viewBox="0 0 720 200" :class="$style.land" preserveAspectRatio="none" aria-hidden="true">
				<path d="M0 156L85 134 135 147 232 123 257 128 322 97 346 110 401 71 472 118 604 91 720 105V200H0" fill="currentColor" opacity=".32"/>
				<path d="M354 105L401 71 452 105 410 92 404 97 391 90 379 100 372 97Z" fill="var(--MI_THEME-panel)"/>
				<path d="M0 157Q180 188 280 140T520 119L720 82V200H0" fill="currentColor" opacity=".32"/>
				<path v-for="n in 29" :key="n" :transform="`translate(${200+n*18} ${174-16*Math.cos(n/3)}) scale(${0.4+((n*7)%11)/14})`" d="M-3 1h6v-6h12l-8-15h5L4-34h4L0-53l-8 19h4l-8 14h5L-15-5h12z" fill="currentColor" opacity=".62"/>
				<path d="M0 188Q120 167 250 183T600 165L720 157V200H0" fill="var(--MI_THEME-panel)"/>
			</svg>
			<small><i class="ti ti-sparkles" aria-hidden="true"></i> {{ kp.featured }}</small>
			<strong>{{ kp.pick }}</strong>
			<span>{{ kp.view }} <i class="ti ti-arrow-right" aria-hidden="true"></i></span>
			<div :class="$style.stack" aria-hidden="true">
				<XCover v-for="work in picks" :key="work.id" :work="work"/>
			</div>
		</MkA>
		<MkA v-if="$i && !featured && !category && !text.trim()" to="/works/peers" class="_panel" :class="$style.peers">
			<i class="ti ti-users" aria-hidden="true"></i>
			<div><strong>{{ kp.peersTitle }}</strong><small>{{ kp.peersLead }}</small></div>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<XEssays v-if="!featured && !category && !text.trim()"/>
		<section v-if="discovery?.reviews.length || discoveryError" class="_panel" :class="$style.section">
			<template v-if="discovery?.reviews.length">
				<h2><i class="ti ti-message-circle" aria-hidden="true"></i> {{ kp.reviews }}</h2>
				<div v-for="item in discovery.reviews" :key="item.work.id + item.user.id" :data-scroll-anchor="item.work.id + item.user.id" :class="$style.review">
					<MkAvatar :user="item.user" :class="$style.avatar"/>
					<div>
						<div :class="$style.author">
							<MkUserName :user="item.user" class="_nowrap"/>
							<b v-if="item.score">★ {{ item.score.toFixed(1) }}</b>
							<small><MkTime :time="item.updatedAt"/></small>
						</div>
						<MkA :to="'/works/' + item.work.id + '?review=' + item.reviewId">
							<span class="_link">{{ item.work.title }}</span>
							<p v-if="item.spoiler"><i class="ti ti-eye-off" aria-hidden="true"></i> {{ kp.spoiler }} · {{ kp.readReview }}</p>
							<p v-else>{{ item.review }}</p>
						</MkA>
					</div>
				</div>
			</template>
			<MkError v-if="discoveryError" @retry="discover"/>
		</section>
		<section class="_panel" :class="$style.section">
			<div :class="$style.heading">
				<h2><i class="ti ti-books" aria-hidden="true"></i> {{ featured ? kp.featured : kp.all }}</h2>
				<MkA v-if="!discovery?.hot.length" :to="rankingPath" class="_link">{{ kp.ranking }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			</div>
			<div v-if="featured && works.length" :class="$style.selections">
				<MkA v-for="work in works" :key="work.id" :data-scroll-anchor="work.id" :to="'/works/' + work.id">
					<XCover :work="work"/>
					<div>
						<strong>{{ work.title }}</strong>
						<small><b v-if="work.count">★ {{ work.average.toFixed(1) }}</b> {{ [work.categoryName, work.year || '', work.mediaInfo, work.aliases].filter(Boolean).join(' · ') }}</small>
						<p v-if="work.description">{{ work.description }}</p>
						<span class="_link">{{ hub.work }} <i class="ti ti-chevron-right" aria-hidden="true"></i></span>
					</div>
				</MkA>
			</div>
			<div v-else-if="works.length" :class="$style.grid">
				<MkA v-for="work in works" :key="work.id" :data-scroll-anchor="work.id" :to="'/works/' + work.id" :class="$style.tile">
					<XCover :work="work"/>
					<strong class="_nowrap" :title="work.title">{{ work.title }}</strong>
					<small><b v-if="work.count" :title="fmt.voters({ n: work.count })">★ {{ work.average.toFixed(1) }}</b> {{ work.categoryName }}<template v-if="work.year"> · {{ work.year }}</template></small>
					<small v-if="work.mediaInfo" class="_nowrap" :title="work.mediaInfo">{{ work.mediaInfo }}</small>
					<small v-if="work.episodes" class="_link">{{ fmt.available({ n: work.episodes }) }}</small>
				</MkA>
			</div>
			<MkLoading v-if="loading"/>
			<MkError v-else-if="failed" @retry="load(works.length > 0)"/>
			<div v-else-if="!works.length" class="_gaps" :class="[$style.empty, { [$style.compact]: text.trim() && !featured }]">
				<span>{{ text || category || featured ? kp.noMatch : kp.empty }}</span>
				<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
			</div>
			<MkButton v-else-if="more" rounded full @click="load(true)">{{ i18n.ts.more }}</MkButton>
		</section>
		<XLookup v-if="$i && text.trim() && !featured && !loading && !failed && !more" :key="JSON.stringify([text, category])" :query="text.trim()" :category="category" @imported="load()"/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import XEssays from './kuping-essays.vue';
import XWorkAlerts from '@/pages/kuping-alerts.vue';
import { catalogueCategories } from '@/utility/interest-directory.js';
import { computed, nextTick, onActivated, onDeactivated, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import { changedWorkScore } from '@/composables/work-score.js';
import { useRouter } from '@/router.js';
import { instance } from '@/instance.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkButton from '@/components/MkButton.vue';
import { $i } from '@/i.js';
import XRecommendations from './kuping-recommendations.vue';
import XLookup from './kuping-lookup.vue';
import XCover from './kuping-cover.vue';
import feed from './community-feed.module.scss';

const props = defineProps<{ query?: string; featured?: string; initialCategory?: string }>();
const kp = i18n.ts._kuping;
const hub = i18n.ts._communityWorks;
const fmt = i18n.tsx._kuping;
const router = useRouter();
const categories = computed(() => catalogueCategories(instance.interestCategories ?? []));
const category = ref(props.initialCategory ?? '');
const rankingPath = computed(() => '/works/ranking' + (category.value ? '?category=' + encodeURIComponent(category.value) : ''));
const hotPath = computed(() => rankingPath.value + (category.value ? '&' : '?') + 'board=hot');
const text = ref(props.query?.slice(0, 120) ?? '');
const input = ref<HTMLInputElement>();
const searchOpen = ref(Boolean(text.value));
const pageSize = 20;
const works = shallowRef<entities.WorksSearchResponse>([]);
const picks = shallowRef<entities.WorksSearchResponse>([]);
const loading = ref(true);
const failed = ref(false);
const more = ref(false);
let request: AbortController | undefined;

const discovery = shallowRef<entities.WorksDiscoverResponse>();
const discoveryError = ref(false);
let discoveryRequest: AbortController | undefined;

async function discover() {
	discoveryRequest?.abort();
	discoveryError.value = false;
	if (props.featured || text.value.trim()) return;
	const current = discoveryRequest = new AbortController();
	const timeout = window.setTimeout(() => current.abort(), 15000);
	try {
		const data = await misskeyApi('works/discover', { category: category.value || undefined }, undefined, current.signal);
		if (!current.signal.aborted) discovery.value = data;
	} catch {
		if (current === discoveryRequest) {
			discovery.value = undefined;
			discoveryError.value = true;
		}
	} finally {
		window.clearTimeout(timeout);
	}
}

useReadingPosition(useTemplateRef('rootEl'), () => JSON.stringify([text.value, category.value, props.featured]), () => {
	return more.value && !loading.value && !failed.value ? load(true) : undefined;
});

watch(changedWorkScore, score => {
	if (!score) return;
	works.value = works.value.map(work => work.id === score.id ? { ...work, ...score } : work);
	if (discovery.value) {
		discovery.value = { ...discovery.value, reviews: discovery.value.reviews.filter(item => item.work.id !== score.id || item.user.id !== $i?.id) };
	}
});

let returning = false;
onDeactivated(() => returning = true);
onActivated(() => {
	if (!returning) return;
	returning = false;
	void discover();
});

async function toggleSearch() {
	searchOpen.value = !searchOpen.value;
	if (!searchOpen.value) text.value = '';
	await nextTick();
	input.value?.focus();
}

async function load(append = false) {
	request?.abort();
	const current = new AbortController();
	request = current;
	const timeout = window.setTimeout(() => current.abort(), 15000);
	const signal = current.signal;
	loading.value = true;
	failed.value = false;
	try {
		const query = text.value.trim();
		const rows = await misskeyApi('works/search', {
			query, category: category.value || undefined, featured: props.featured ? true : undefined,
			limit: pageSize + 1, offset: append ? works.value.length : 0,
		}, undefined, signal);
		if (current.signal.aborted) return;
		more.value = rows.length > pageSize;
		works.value = [...(append ? works.value : []), ...rows.slice(0, pageSize)];
		if (!append && !category.value && !query && !props.featured) {
			picks.value = rows.filter(work => work.featured).slice(0, 3);
			if (more.value && picks.value.length < 3) {
				const selected = await misskeyApi('works/search', { featured: true, limit: 3 }, undefined, signal).catch(() => null);
				if (selected && !current.signal.aborted) picks.value = selected;
			}
		}
	} catch {
		if (request === current) failed.value = true;
	} finally {
		window.clearTimeout(timeout);
		if (request === current) loading.value = false;
	}
}

watch(() => props.initialCategory, value => category.value = value ?? '');
watch(() => props.query, q => {
	text.value = q?.slice(0, 120) ?? '';
	searchOpen.value = !!text.value;
});
watch([text, category, () => props.featured], (_, old, onCleanup) => {
	request?.abort();
	request = undefined;
	discoveryRequest?.abort();
	discoveryRequest = undefined;
	discoveryError.value = false;
	discovery.value = undefined;
	works.value = [];
	picks.value = [];
	loading.value = true;
	const timer = window.setTimeout(() => {
		if (router.currentRoute.value.path === '/works' &&
			(text.value !== (props.query ?? '') || category.value !== (props.initialCategory ?? ''))) {
			router.replace('/works', { query: {
				...(text.value ? { q: text.value } : {}),
				...(category.value ? { category: category.value } : {}),
				...(props.featured ? { featured: props.featured } : {}),
			} });
		}
		void discover();
		load();
	}, text.value && old.length ? 240 : 0);
	onCleanup(() => window.clearTimeout(timer));
}, { immediate: true });
onUnmounted(() => {
	discoveryRequest?.abort();
	discoveryRequest = undefined;
	request?.abort();
	request = undefined;
});

definePage(() => ({ title: kp.name, icon: 'ti ti-star' }));
</script>

<style lang="scss" module>
.awards {
	background: linear-gradient(115deg, #10234a, #304e82);
	color: #ffe2a0;
	border-radius: var(--MI-radius);
	padding: 18px 20px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 6px;
	span { font-size: .86rem; color: #fff; }
}

.peers {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 14px 18px;
	> i { color: var(--MI_THEME-accent); }
	> i:first-child { font-size: 21px; border-radius: 50%; background: var(--MI_THEME-accentedBg); padding: 10px; }
	> div { flex: 1; }
	small { display: block; margin-top: 4px; opacity: .8; }
}
.heading, .author {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 14px;
	> :first-child { margin-right: auto; }
	small, b { flex: none; }
}
.rule, .author small { color: var(--home-muted, var(--MI_THEME-fg)); font-size: 12px; }
.section b { color: color-mix(in srgb, var(--MI_THEME-fg) 42%, #f59e0b); margin-right: 3px; }
.review {
	display: grid;
	grid-template-columns: 38px minmax(0, 1fr);
	gap: 10px;
	overflow-wrap: anywhere;
	& + & { padding-top: 13px; border-top: 1px solid var(--MI_THEME-divider); }
	span { font-size: 13px; }
	p {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		font-size: 14px;
		line-height: 1.55;
		margin: 4px 0 0;
	}
}
.author { margin-bottom: 3px; }
.avatar { width: 38px; height: 38px; }
.tools {
	display: flex;
	justify-content: flex-end;
	> * { display: grid; place-items: center; min-width: 0; width: 44px; height: 44px; font-size: 19px; }
}
.header.header {
	grid-template-columns: min(34%, 132px) minmax(0, 1fr) min(34%, 132px);
	> :first-child { width: 54px; }
	border-radius: 0;
	> i { justify-self: start; font-size: 20px; color: var(--MI_THEME-accent); }
}

.tabs, .search {
	max-width: var(--home-width, 740px);
	margin-inline: auto;
	background: var(--MI_THEME-panel);
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
}

.search {
	padding: 4px 16px;
	box-sizing: border-box;
	border-radius: 0;
	input {
		width: 100%;
		box-sizing: border-box;
		height: 42px;
		background: var(--MI_THEME-bg);
		color: inherit;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 22px;
		padding-inline: 16px;
		font-size: 16px;
	}
}

.hero {
	position: relative;
	isolation: isolate;
	overflow: hidden;
	border-radius: var(--MI-radius);
	padding-left: 4.5%;
	height: 192px;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	justify-content: center;
	background: linear-gradient(125deg, var(--MI_THEME-panel), color-mix(in srgb, var(--MI_THEME-brand, var(--MI_THEME-accent)) 52%, var(--MI_THEME-panel)));
	&::before {
		content: '';
		position: absolute;
		z-index: -2;
		top: 14%;
		left: 48%;
		height: 25%;
		aspect-ratio: 1;
		border-radius: 50%;
		background: color-mix(in srgb, var(--MI_THEME-warn) 22%, var(--MI_THEME-panel));
	}
	&::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(90deg, var(--MI_THEME-panel), transparent 58%);
	}
	strong { font-size: clamp(21px, 3.6vw, 31px); margin: 5px 0 15px; }
	small { font-weight: 600; }
	span { background: var(--MI_THEME-panel); padding: 7px 15px; border-radius: 20px; color: var(--MI_THEME-accent); font-size: 13px; }
	strong, small, span { max-width: 45%; }
}

.land {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	color: var(--MI_THEME-brand, var(--MI_THEME-accent));
	z-index: -1;
}

.stack {
	position: absolute;
	right: 3%;
	top: 0;
	width: 41%;
	height: 100%;
	display: flex;
	justify-content: center;
	align-items: center;
	> * {
		position: absolute;
		width: 34%;
		max-height: 80%;
		border: 2px solid var(--MI_THEME-panel);
		box-shadow: 0 5px 16px var(--MI_THEME-shadow);
		&:first-child:not(:only-child) { transform: translate(-80%, 2%) rotate(-13deg); }
		&:last-child:not(:only-child) { transform: translate(80%, 2%) rotate(14deg); }
		&:nth-child(2):not(:last-child) { z-index: 1; width: 39%; transform: rotate(3deg); }
	}
}

.section {
	padding: 21px;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 17px;
	h2 { margin: 0; font-size: 1.18rem; }
	i { color: var(--MI_THEME-brand, var(--MI_THEME-accent)); }
}

.selections {
	> a {
		display: grid;
		grid-template-columns: min(26%, 102px) minmax(0, 1fr);
		gap: 16px;
		align-items: center;
		overflow-wrap: anywhere;
		& + a { border-top: 1px solid var(--MI_THEME-divider); padding-top: 16px; margin-top: 16px; }
	}
	strong { font-size: 1.1rem; }
	small { display: block; margin: 5px 0 9px; }
	p { margin: 6px 0 12px; line-height: 1.7; }
}
.grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 20px 14px; }
.tile {
	display: flex;
	flex-direction: column;
	gap: 4px;
	strong { margin-top: 5px; }
	small { color: var(--home-muted, var(--MI_THEME-fg)); overflow-wrap: anywhere; }
}
.empty { text-align: center; padding-block: 36px; }
.compact { padding-block: 4px; }

@media (max-width: 600px) {
	.hero { height: 144px; }
	.section { padding: 15px; gap: 13px; }
	.grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 10px; }
	.grid.hot {
		grid-template-columns: none;
		grid-auto-flow: column;
		grid-auto-columns: calc((100% - 20px) / 3);
		overflow-x: auto;
		scroll-snap-type: x proximity;
		scrollbar-width: thin;
		> a { scroll-snap-align: start; }
	}
	.tile strong { font-size: 13px; }
	.tabs { border-radius: 0; min-height: 44px; }
}
</style>
