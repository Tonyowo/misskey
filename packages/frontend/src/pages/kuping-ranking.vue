<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="[feed.bar, $style.header]">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ kp.ranking }}</strong>
			<div>
				<button class="_button" :aria-label="i18n.ts.share" @click="shareBoard"><i class="ti ti-share" aria-hidden="true"></i></button>
				<MkA v-if="$i" to="/works/library" :aria-label="kp.library"><i class="ti ti-books" aria-hidden="true"></i></MkA>
			</div>
		</div>
	</template>
	<div ref="rootEl" :class="feed.feed">
		<section class="_panel" :class="$style.filters">
			<div :class="[feed.tabs, $style.tabs]">
				<button v-for="key in boards" :key="key" class="_button" :aria-pressed="key === selected" @click="key !== selected && change(key, category, 0)">{{ labels[key] }}</button>
			</div>
			<div :class="$style.categories">
				<button class="_button" :aria-pressed="!category" @click="change(selected, '', periodOffset)">{{ i18n.ts.all }}</button>
				<button v-for="row in categories" :key="row.id" class="_button" :aria-pressed="row.id === category" @click="change(selected, row.id, periodOffset)">{{ row.name }}</button>
			</div>
			<div :class="$style.meta">
				<template v-if="calendar">
					<button class="_button" :disabled="periodOffset >= 11" :aria-label="kp.rankEarlier" @click="change(selected, category, periodOffset + 1)"><i class="ti ti-chevron-left" aria-hidden="true"></i></button>
					<strong>{{ result?.period || '…' }}</strong>
					<button class="_button" :disabled="!periodOffset" :aria-label="kp.rankLater" @click="change(selected, category, periodOffset - 1)"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
				</template>
				<span v-else>{{ selected === 'hot' ? kp.rankWeek : kp.rankAllTime }}</span>
				<MkA v-if="selected === 'year'" class="_link" :class="$style.awardLink" :to="result && Number(result.period) >= 2026 ? '/works/awards?year=' + result.period : '/works/awards'">{{ kp.awards }}</MkA>
				<button class="_button" :class="$style.info" :disabled="!result" :aria-expanded="!!result && rules" @click="rules = !rules"><i class="ti ti-info-circle" aria-hidden="true"></i> {{ kp.rankRules }}</button>
			</div>
			<div v-if="rules && result" :class="$style.rules">
				<div v-if="calendar">{{ kp.rankPeriod }}</div>
				<div>{{ selected === 'hot' ? kp.hotRule : fmt.rankWeight({ min: result.minimum, prior: result.prior }) }}</div>
				<div>{{ kp.rankLimit }}</div>
				<div>{{ kp.auditPublic }}</div>
			</div>
		</section>
		<MkLoading v-if="loading"/>
		<MkError v-else-if="failed" @retry="load()"/>
		<section v-else-if="result?.items.length" class="_panel" :class="$style.list">
			<MkA v-for="({ work, participants, weighted }, index) in result.items" :key="work.id" :data-scroll-anchor="work.id" :to="'/works/' + work.id" :class="$style.item">
				<b :class="$style.rank">{{ index + 1 }}</b>
				<XCover :work="work"/>
				<div :class="$style.copy">
					<strong>{{ work.title }}</strong>
					<small>{{ [catalogueName(work.category, work.categoryName, work.parent), work.year || ''].filter(Boolean).join(' · ') }}</small>
					<span v-if="mediaLine(work.mediaInfo) || work.aliases || work.description" class="_nowrap">{{ mediaLine(work.mediaInfo) || work.aliases || work.description }}</span>
				</div>
				<div :class="$style.value">
					<b v-if="work.count">★ {{ work.average.toFixed(1) }}</b>
					<small v-else>{{ kp.noScore }}</small>
					<small v-if="rules && weighted != null">{{ fmt.rankWeighted({ score: weighted.toFixed(2) }) }}</small>
					<small>{{ selected === 'hot' ? fmt.rankActive({ n: participants }) : fmt.voters({ n: work.count }) }}</small>
				</div>
			</MkA>
		</section>
		<section v-else-if="result" class="_panel _gaps" :class="$style.empty">
			<i class="ti ti-podium" aria-hidden="true"></i>
			<strong>{{ kp.rankQuiet }}</strong>
			<small v-if="selected !== 'hot'">{{ fmt.rankThreshold({ n: result.minimum }) }}</small>
			<MkA v-if="!suggestions.length" class="_link" :to="cataloguePath">{{ kp.explore }}</MkA>
		</section>
		<section v-if="result && !result.items.length && suggestions.length" class="_panel" :class="$style.shelf">
			<h2><i class="ti ti-layout-grid" aria-hidden="true"></i> {{ kp.explore }}<MkA :to="cataloguePath" class="_link">{{ kp.all }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA></h2>
			<div :class="{ [$style.compact]: suggestions.length < 3 }">
				<MkA v-for="work in suggestions" :key="work.id" :to="'/works/' + work.id">
					<XCover :work="work"/>
					<strong class="_nowrap" :title="work.title">{{ work.title }}</strong>
					<small>{{ [catalogueName(work.category, work.categoryName, work.parent), work.year || ''].filter(Boolean).join(' · ') }}</small>
				</MkA>
			</div>
		</section>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { mediaLine } from './kuping-media.js';
import { computed, onActivated, onDeactivated, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { url } from '@@/js/config.js';
import { shareUrl } from '@/utility/share-url.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { definePage } from '@/page.js';
import { mainRouter, useRouter } from '@/router.js';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import { catalogueName, catalogueCategories, unrankedSuggestions } from '@/utility/interest-directory.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import XCover from './kuping-cover.vue';
import feed from './community-feed.module.scss';

const props = defineProps<{ board?: string; category?: string; offset?: string }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const router = useRouter();
const boards = ['top', 'hot', 'month', 'year'] as const;
const labels = { top: kp.topRated, hot: kp.hotRank, month: kp.monthRank, year: kp.yearRank };
const selected = computed(() => boards.find(key => key === props.board) ?? 'top');
const categories = computed(() => catalogueCategories(instance.interestCategories ?? []));
const category = computed(() => categories.value.find(row => row.id === props.category)?.id ?? '');
const cataloguePath = computed(() => category.value ? '/works?category=' + encodeURIComponent(category.value) : '/works');
const calendar = computed(() => selected.value === 'month' || selected.value === 'year');
const periodOffset = computed(() => calendar.value && /^(?:[0-9]|1[01])$/.test(props.offset ?? '') ? Number(props.offset) : 0);
const scope = computed(() => JSON.stringify([selected.value, category.value, periodOffset.value]));
const rules = ref(false);
const result = shallowRef<entities.WorksRankingResponse>();
const loading = ref(true);
const failed = ref(false);
const suggestions = shallowRef<entities.WorksDiscoverResponse['daily']>([]);
let request: AbortController | undefined;

function shareBoard() {
	const params = new URLSearchParams({ board: selected.value });
	if (category.value) params.set('category', category.value);
	if (periodOffset.value) params.set('offset', String(periodOffset.value));
	void shareUrl(url + '/works/ranking?' + params.toString());
}

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace('/works', { query: category.value ? { category: category.value } : {} });
}

function change(board: typeof boards[number], id: string, offset: number) {
	router.replace('/works/ranking', { query: {
		board, ...(id ? { category: id } : {}), ...(offset ? { offset: String(offset) } : {}),
	} });
}

async function load(refresh = false) {
	request?.abort();
	const current = request = new AbortController();
	const timeout = window.setTimeout(() => current.abort(), 15000);
	loading.value = !refresh || !result.value;
	failed.value = false;
	if (!refresh) result.value = undefined;
	try {
		const page = await misskeyApi('works/ranking', {
			board: selected.value, category: category.value || undefined, periodOffset: periodOffset.value,
		}, undefined, current.signal);
		if (!current.signal.aborted) result.value = page;
	} catch {
		if (current === request) failed.value = true;
	} finally {
		window.clearTimeout(timeout);
		if (current === request) loading.value = false;
	}
}

watch(result, async (page, _, onCleanup) => {
	suggestions.value = [];
	if (!page || page.items.length) return;
	const controller = new AbortController();
	onCleanup(() => controller.abort());
	const timer = window.setTimeout(() => controller.abort(), 10000);
	try {
		const data = await misskeyApi('works/discover', { category: category.value || undefined }, undefined, controller.signal);
		if (!controller.signal.aborted) suggestions.value = unrankedSuggestions(data.daily, data.fresh, data.season, data.hot);
	} catch {
		// Recommendations are optional. Leave the ranking and its filters usable.
	} finally {
		window.clearTimeout(timer);
	}
});

let returning = false;
onDeactivated(() => returning = true);
onActivated(() => {
	if (returning) void load(true);
	returning = false;
});
watch(scope, () => load(), { immediate: true });
useReadingPosition(useTemplateRef('rootEl'), () => scope.value);
onUnmounted(() => {
	request?.abort();
	request = undefined;
});
definePage(() => ({ title: kp.ranking, icon: 'ti ti-podium' }));
</script>

<style lang="scss" module>
.header.header {
	grid-template-columns: 88px minmax(0, 1fr) 88px;
	> button { width: 48px; }
	> div { display: flex; justify-content: end; }
	> div > * { display: grid; place-items: center; width: 44px; height: 44px; font-size: 18px; }
}
.filters, .list { padding-inline: clamp(14px, 3vw, 22px); }
.tabs.tabs {
	justify-content: safe center;
	gap: clamp(8px, 4vw, 38px);
	border-bottom: 1px solid var(--MI_THEME-divider);
	border-radius: 0;
	min-height: 46px;
	button { padding: 0 5px; font-size: 15px; }
}
.categories {
	display: flex;
	gap: 5px;
	overflow-x: auto;
	scrollbar-width: thin;
	padding-top: 9px;
	button {
		flex: none;
		padding-inline: clamp(6px, 2vw, 12px);
		min-height: 36px;
		font-size: 14px;
		border-radius: 24px;
		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: 600;
		}
	}
}
.meta {
	flex-wrap: wrap;
	display: flex;
	align-items: center;
	min-height: 44px;
	font-size: 13px;
	color: var(--home-muted, var(--MI_THEME-fg));
	button { min-width: 38px; min-height: 44px; }
	button:disabled { opacity: .38; }
}
.meta > :not(.awardLink) + .info { margin-left: auto; }
.info {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding-inline: 6px;
	&:enabled:hover, &[aria-expanded=true] { color: var(--MI_THEME-accent); }
}
.awardLink { margin-left: auto; padding: 12px 8px; }
.rules { font-size: 14px; line-height: 1.75; padding: 4px 0 14px; }
.item {
	display: grid;
	grid-template-columns: 30px 66px minmax(0, 1fr) auto;
	align-items: center;
	gap: 14px;
	padding-block: 14px;
	& + & { border-top: 1px solid var(--MI_THEME-divider); }
	&:hover .copy strong { color: var(--MI_THEME-accent); }
	small { display: block; color: var(--home-muted, var(--MI_THEME-fg)); margin-top: 6px; }
}
.rank {
	text-align: center;
	font-size: 16px;
	line-height: 1.8;
	border-radius: 8px;
	color: var(--home-muted, var(--MI_THEME-fg));
}
.item:nth-child(-n+3) .rank { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); }
.copy {
	min-width: 0;
	overflow-wrap: anywhere;
	span { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 8px; font-size: 13px; color: var(--home-muted, var(--MI_THEME-fg)); }
}
.value {
	text-align: right;
	b { color: color-mix(in srgb, var(--MI_THEME-fg) 42%, var(--MI_THEME-warn)); font-size: 18px; }
}
.empty {
	padding: 24px 16px;
	small { color: var(--home-muted, var(--MI_THEME-fg)); }
	text-align: center;
	i { align-self: center; margin-inline: auto; color: var(--MI_THEME-accent); font-size: 30px; }
}
.shelf {
	padding: clamp(14px, 3vw, 22px);
	h2 {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 16px;
		margin: 0 0 14px;
		a { margin-left: auto; font-size: 14px; font-weight: 400; }
	}
	i { color: var(--MI_THEME-accent); }
	> div {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: calc((100% - 48px) / 5);
		gap: 12px;
		overflow-x: auto;
		scrollbar-width: thin;
	}
	strong { display: block; font-size: 14px; margin-block: 8px 4px; }
	small { color: var(--home-muted, var(--MI_THEME-fg)); }
}
@media (max-width: 600px) {
	.item { grid-template-columns: 22px 54px minmax(0, 1fr) auto; gap: 9px; padding-block: 12px; font-size: 14px; }
	.item small, .copy span { font-size: 12px; }
	.tabs.tabs { justify-content: space-between; gap: 4px; }
	.tabs.tabs button { font-size: 14px; }
	.shelf > div { grid-auto-columns: calc((100% - 24px) / 3);
		&:has(> :nth-child(4)) { grid-auto-columns: 28%; } }
}
.shelf > .compact {
	grid-auto-flow: row;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
	> a {
		display: grid;
		grid-template-columns: 62px minmax(0, 1fr);
		align-items: center;
		column-gap: 14px;
		> :first-child { grid-row: span 2; }
		strong { align-self: end; }
		small { align-self: start; }
	}
}
@media (max-width: 360px) {
	.item { grid-template-columns: 22px 44px minmax(0, 1fr) auto; gap: 6px; }
	.categories { gap: 2px; }
	.tabs.tabs button { padding-inline: 2px; }
	.value b { font-size: 16px; }
}
</style>
