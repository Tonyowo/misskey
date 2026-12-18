<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="feed.bar">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ kp.awards }}</strong>
			<button class="_button" :aria-label="i18n.ts.copyLink" @click="share"><i class="ti ti-share" aria-hidden="true"></i></button>
		</div>
	</template>
	<div ref="rootEl" :class="feed.feed">
		<MkLoading v-if="loading && !data"/>
		<MkError v-else-if="failed" @retry="load"/>
		<template v-else-if="data">
			<section :class="$style.hero">
				<div :class="$style.cup" aria-hidden="true">
					<img src="./kuping-cup.svg" alt=""/>
				</div>
				<small>{{ data.year }} / {{ stages[data.phase] }}</small>
				<h1>{{ kp.awardTitle }}</h1>
				<p v-if="data.phase !== 'result'">{{ kp.awardLead }}</p>
				<button v-if="data.phase === 'vote' && groups.length" class="_button" @click="seeBallot">{{ kp.awardVote }} <i class="ti ti-arrow-right" aria-hidden="true"></i></button>
				<button v-else class="_button" :aria-expanded="rules" @click="rules = !rules">{{ kp.rankRules }} <i class="ti ti-chevron-down" aria-hidden="true"></i></button>
			</section>
			<section class="_panel" :class="$style.panel">
				<div :class="$style.line">
					<div v-for="(item, index) in timeline" :key="item.label" :aria-current="active === index ? 'step' : undefined" :class="{ [$style.past]: active >= index }">
						<strong>{{ item.label }}</strong>
						<small>{{ item.dates }}</small>
					</div>
				</div>
				<p v-if="rules" :class="$style.rules">{{ fmt.awardRules({ n: data.minimum }) }}</p>
				<div :class="$style.links">
					<button v-if="data.phase === 'vote' && groups.length" class="_textButton" :aria-expanded="rules" @click="rules = !rules">{{ kp.rankRules }} <i class="ti ti-info-circle" aria-hidden="true"></i></button>
					<MkA v-if="data.year > 2026" class="_link" :to="'/works/awards?year=' + (data.year - 1)">‹ {{ data.year - 1 }}</MkA>
					<MkA v-if="data.year < data.currentYear" class="_link" :to="'/works/awards?year=' + (data.year + 1)">{{ data.year + 1 }} ›</MkA>
					<MkA class="_link" :to="board()">{{ kp.yearRank }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				</div>
			</section>
			<section v-if="data.phase === 'vote' && inactive.length" class="_panel" :class="$style.panel">
				<div v-for="ballot in inactive" :key="ballot.category" :class="$style.links">
					<span>{{ kp.awardInactive }} · {{ categoryName(ballot.category) }}</span>
					<button class="_textButton" :disabled="saving || loading" @click="vote(ballot.category, null, kp.awardCancel, categoryName(ballot.category))">{{ kp.awardCancel }}</button>
				</div>
			</section>
			<section v-for="group in groups" :key="group.id" class="_panel" :class="$style.panel" :data-scroll-anchor="group.id">
				<div :class="$style.heading">
					<h2 tabindex="-1"><i class="ti ti-trophy" aria-hidden="true"></i> {{ fmt.awardYear({ category: group.name }) }}</h2>
					<MkA class="_link" :to="board(group.id)">{{ kp.ranking }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				</div>
				<div :class="$style.grid">
					<div v-for="item in group.items" :key="item.work.id" :class="$style.tile">
						<MkA :to="'/works/' + item.work.id">
							<XCover :work="item.work"/>
							<strong class="_nowrap" :title="item.work.title">{{ item.work.title }}</strong>
							<small><b>★ {{ item.work.average.toFixed(1) }}</b> {{ fmt.voters({ n: item.work.count }) }}</small>
						</MkA>
						<button v-if="data.phase === 'vote'" class="_button" :class="$style.vote" :disabled="saving || loading" :aria-pressed="item.mine" :aria-label="action(item, group.chosen) + ' ' + item.work.title" @click="vote(group.id, item.mine ? null : item.work.id, action(item, group.chosen), item.work.title)">
							{{ item.mine ? kp.awardMine + ' · ' + kp.awardCancel : action(item, group.chosen) }}
						</button>
						<small v-else-if="item.mine">{{ kp.awardMine }}</small>
						<strong v-if="item.votes != null">{{ item.votes > 0 && item.votes === group.high ? kp.awardWinner + ' · ' : '' }}{{ fmt.awardVotes({ n: item.votes }) }}</strong>
					</div>
				</div>
			</section>
			<section v-if="!groups.length" class="_panel _gaps" :class="[$style.panel, $style.quiet]">
				<i class="ti ti-trophy" :class="$style.empty" aria-hidden="true"></i>
				<strong>{{ kp.awardEmpty }}</strong>
				<small>{{ fmt.rankThreshold({ n: data.minimum }) }}</small>
				<MkA to="/works" class="_link">{{ kp.explore }}</MkA>
			</section>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { url } from '@@/js/config.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { mainRouter, useRouter } from '@/router.js';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { pleaseLogin } from '@/utility/please-login.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import XCover from './kuping-cover.vue';
import feed from './community-feed.module.scss';

type Awards = entities.WorksAwardsResponse;
type Entry = Awards['items'][number];
const props = defineProps<{ year?: string }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const router = useRouter();
const data = shallowRef<Awards>();
const rules = ref(false);
const failed = ref(false);
const saving = ref(false);
const loading = ref(true);
const stages = { nomination: kp.awardNomination, vote: kp.awardVote, count: kp.awardCount, result: kp.awardResult };
const active = computed(() => data.value?.phase === 'nomination' ? 0 : data.value?.phase === 'result' ? 2 : 1);
const timeline = computed(() => [
	{ label: kp.awardNomination, dates: '01.01 – 12.24' },
	{ label: data.value?.phase === 'count' ? kp.awardCount : kp.awardVote, dates: data.value?.phase === 'count' ? '12.25 – 12.30' : '12.11 – 12.24' },
	{ label: kp.awardResult, dates: '12.31' },
]);

function categoryName(id: string, fallback = id) {
	return instance.interestCategories?.find(row => row.id === id)?.name ?? fallback;
}

const inactive = computed(() => data.value?.ballots.filter(ballot => !data.value?.items.some(row => row.category === ballot.category && row.mine)) ?? []);
const groups = computed(() => {
	const rows = new Map<string, Entry[]>();
	for (const item of data.value?.items ?? []) {
		if (!rows.has(item.category)) rows.set(item.category, []);
		rows.get(item.category)!.push(item);
	}
	return Array.from(rows, ([id, items]) => {
		items.sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0));
		const name = categoryName(id, items[0].work.categoryName);
		return { id, items, name, high: items[0].votes, chosen: data.value?.ballots.some(ballot => ballot.category === id) ?? false };
	});
});

function seeBallot() {
	const first = rootEl.value?.querySelector<HTMLElement>('[data-scroll-anchor] h2');
	first?.focus({ preventScroll: true });
	first?.scrollIntoView({ block: 'center' });
}

function share() {
	copyToClipboard(url + '/works/awards' + (data.value ? '?year=' + data.value.year : ''));
}

function board(category?: string) {
	const offset = data.value ? data.value.currentYear - data.value.year : 0;
	return '/works/ranking?board=year&offset=' + offset + (category ? '&category=' + encodeURIComponent(category) : '');
}

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace('/works');
}

function action(item: Entry, chosen: boolean) {
	return item.mine ? kp.awardCancel : chosen ? kp.awardChange : kp.awardCast;
}

async function vote(category: string, workId: string | null, label: string, title: string) {
	const page = data.value;
	if (!page || saving.value || loading.value) return;
	saving.value = true;
	try {
		if (!await pleaseLogin()) return;
		if ((await os.confirm({ type: 'question', text: fmt.awardConfirm({ action: label, title }) })).canceled || page !== data.value) return;
		try {
			const previous = page.ballots.find(ballot => ballot.category === category)?.workId ?? null;
			await os.apiWithDialog('works/award-vote', { year: page.year, category, workId, previous }, undefined, {
				INVALID_AWARD_VOTE: { text: kp.awardUpdated },
			});
		} catch {
			// The API dialog reports failures, including a closed voting window.
		}
		if (page === data.value && request) await load();
	} finally {
		saving.value = false;
	}
}

let request: AbortController | undefined;

async function load() {
	request?.abort();
	const current = request = new AbortController();
	const timer = window.setTimeout(() => current.abort(), 15000);
	loading.value = true;
	failed.value = false;
	try {
		const year = Number(props.year);
		const result = await misskeyApi('works/awards', { year: Number.isInteger(year) && year >= 2026 && year <= 9999 ? year : undefined }, undefined, current.signal);
		if (current === request) data.value = result;
	} catch {
		if (current === request) failed.value = true;
	} finally {
		window.clearTimeout(timer);
		if (current === request) loading.value = false;
	}
}

let returning = false;
onDeactivated(() => returning = true);
onActivated(() => {
	if (returning) void load();
	returning = false;
});
watch(() => props.year, () => {
	data.value = undefined;
	void load();
}, { immediate: true });
const rootEl = useTemplateRef<HTMLDivElement>('rootEl');
useReadingPosition(rootEl, () => props.year ?? '');
onUnmounted(() => {
	request?.abort();
	request = undefined;
});
definePage(() => ({ title: kp.awards, icon: 'ti ti-trophy' }));
</script>

<style lang="scss" module>
.hero {
	position: relative;
	isolation: isolate;
	overflow: hidden;
	border-radius: var(--MI-radius);
	color: #ffe3a4;
	background: radial-gradient(ellipse at 84% 70%, #395889, transparent 58%), linear-gradient(110deg, #11234b, #21386a);
	padding: clamp(18px, 3vw, 30px);
	padding-right: 42%;
	overflow-wrap: anywhere;

	&::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -2;
		background: radial-gradient(circle, #ffe3a48a 1px, transparent 1px) 7px 3px / 67px 49px;
	}

	small { font-weight: 700; letter-spacing: .17em; }
	h1 { font-size: clamp(21px, 4vw, 32px); margin: 8px 0; }
	p { color: white; font-size: clamp(12px, 2vw, 15px); margin: 8px 0; }
	button { background: #ffe3a4; color: #392911; border-radius: 24px; font-size: 14px; padding: 0 15px; min-height: 38px; margin-top: 5px; }
}

.cup {
	position: absolute;
	inset: 0 0 0 56%;
	display: grid;
	place-items: center;
	z-index: -1;

	img { width: 100%; max-height: 100%; position: absolute; filter: drop-shadow(0 6px 15px #ffc34a38); }
}

.quiet { text-align: center; }
.empty { margin-inline: auto; color: var(--MI_THEME-accent); font-size: 32px; }
.panel { padding: clamp(14px, 3vw, 22px); }
.line {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	text-align: center;
	font-size: .96rem;

	div {
		position: relative;
		padding-top: 18px;

		&::before, &::after { content: ''; position: absolute; background: var(--MI_THEME-divider); }
		&::before { left: 0; right: 0; top: 4px; height: 3px; }
		&:first-child::before { left: 50%; }
		&:last-child::before { right: 50%; }
		&::after { top: 0; left: calc(50% - 5px); height: 11px; width: 11px; border-radius: 50%; }
		&.past::after, &.past::before { background: var(--MI_THEME-brand, var(--MI_THEME-accent)); }
		&[aria-current] {
			color: var(--MI_THEME-accent);
			&:not(:first-child):not(:last-child)::before { background: linear-gradient(to right, var(--MI_THEME-brand, var(--MI_THEME-accent)) 50%, var(--MI_THEME-divider) 50%); }
			&:first-child::before { background: var(--MI_THEME-divider); }
			&::after { box-shadow: 0 0 0 5px var(--MI_THEME-accentedBg); }
		}
	}

	small { display: block; margin-top: 5px; font-variant-numeric: tabular-nums; }
}
.rules { line-height: 1.7; font-size: .93rem; }
.links, .heading { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: .92rem; }
.links { padding-top: 12px; justify-content: center; }
.heading {
	justify-content: space-between;
	margin-bottom: 12px;

	h2 { font-size: 1.06rem; margin: 0; }
	i { color: var(--MI_THEME-accent); }
}
.grid {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 16px 12px;
}
.tile {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
	font-size: .95rem;

	a { display: block; }
	b { color: var(--MI_THEME-warn); white-space: nowrap; }
	small { color: var(--home-muted, var(--MI_THEME-fg)); line-height: 1.65; }
	a strong, a small { display: block; margin-top: 6px; }
	a:hover strong, > strong { color: var(--MI_THEME-accent); }
}
.vote {
	margin-top: auto;
	color: var(--MI_THEME-accent);
	font-weight: 600;
	background: var(--MI_THEME-accentedBg);
	min-height: 42px;
	border-radius: 24px;
	font-size: .9rem;
	&[aria-pressed=true] { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); }
	&:disabled { opacity: .65; }
}
@media (max-width: 650px) {
	.grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 10px; }
	.tile { font-size: .9rem; small { font-size: 12px; } }
	.hero h1 { font-size: clamp(20px, 5.6vw, 28px); }
	.line { font-size: .9rem; }
}
</style>
