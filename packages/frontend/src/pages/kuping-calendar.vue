<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="feed.bar">
			<MkA to="/works" :aria-label="kp.name"><i class="ti ti-arrow-left" aria-hidden="true"></i></MkA>
			<strong>{{ kp.calendarTitle }}</strong>
			<MkA to="/works/library" :aria-label="kp.library"><i class="ti ti-books" aria-hidden="true"></i></MkA>
		</div>
	</template>
	<div :class="feed.feed">
		<MkError v-if="failed || watchFailed" @retry="retry"/>
		<MkLoading v-else-if="!result"/>
		<template v-else>
			<section class="_panel" :class="$style.card">
				<div :class="$style.nav">
					<strong>{{ month }}</strong>
					<button class="_button" :aria-label="kp.prevWeek" @click="move(-1)"><i class="ti ti-chevron-left" aria-hidden="true"></i></button>
					<button class="_textButton" :aria-label="kp.calendarToday" @click="goToday">{{ i18n.ts.today }}</button>
					<button class="_button" :aria-label="kp.nextWeek" @click="move(1)"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
				</div>
				<div :class="$style.week">
					<button v-for="day in days" :key="day" class="_button" :aria-pressed="selected === day" :aria-current="day === result.today ? 'date' : undefined" :aria-label="day" @click="selected = selected === day ? '' : day">
						<small>{{ day === result.today ? i18n.ts.today : weekday.format(new Date(day)) }}</small>
						<strong>{{ Number(day.slice(-2)) }}</strong>
						<span :class="{ [$style.dot]: scheduled.has(day) }"></span>
					</button>
				</div>
				<div :class="[feed.tabs, $style.filters]">
					<button class="_button" :aria-pressed="!selected" @click="selected = ''">{{ kp.calendarWeek }}</button>
					<button class="_button" :aria-pressed="selected === 'shelf'" @click="selected = 'shelf'">{{ kp.calendarShelf }} · {{ items.length }}</button>
					<button class="_button" :aria-pressed="selected === 'alerts'" :title="kp.calendarAlerts" @click="selected = 'alerts'"><i class="ti ti-bell" aria-hidden="true"></i> {{ i18n.ts.notifications }}<span v-if="unread.length"> · {{ unread.length }}</span></button>
				</div>
				<small v-if="selected === 'alerts'">{{ kp.calendarHint }}</small>
				<button v-if="selected === 'alerts' && unread.length" class="_textButton" :disabled="busy" @click="markAllRead">{{ kp.calendarRead }}</button>
				<div v-if="preview" :class="$style.quiet">
					<span>{{ kp.calendarQuiet }}</span>
					<MkA class="_link" to="/works/library">{{ kp.library }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				</div>
				<div v-else-if="!rows.length" :class="$style.empty">
					<i class="ti ti-calendar-event" aria-hidden="true"></i>
					<p>{{ !items.length ? kp.calendarEmpty : selected === 'alerts' ? i18n.ts.noNotifications : selected ? kp.calendarDayEmpty : kp.calendarQuiet }}</p>
					<button v-if="items.length && selected !== 'shelf'" class="_textButton" @click="selected = 'shelf'">{{ kp.calendarShelf }}</button>
					<MkA v-else class="_link" to="/works">{{ kp.explore }}</MkA>
				</div>
			</section>
			<section v-for="group in groups" :key="group.day" class="_panel" :class="$style.card">
				<div v-if="preview" :class="$style.date">
					<i class="ti ti-rss" aria-hidden="true"></i> {{ kp.calendarShelf }}
					<button v-if="items.length > group.rows.length" class="_textButton" @click="selected = 'shelf'">{{ i18n.ts.all }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
				</div>
				<div v-if="group.day" :class="$style.date">
					<i class="ti ti-calendar-event" aria-hidden="true"></i>
					<time :datetime="group.day">{{ dayLabel.format(new Date(group.day)) }}</time>
					<span>{{ group.rows.length }}</span>
				</div>
				<article v-for="{ item, label, key, planned } in group.rows" :key="key" :class="$style.row">
					<MkA :to="'/works/' + item.id" :aria-label="item.title" @click="selected === 'alerts' && read(item)"><XCover :work="item"/></MkA>
					<div>
						<MkA :to="'/works/' + item.id" @click="selected === 'alerts' && read(item)"><strong>{{ item.title }}</strong></MkA>
						<small>{{ label }}</small>
						<small>{{ catalogueName(item.category, item.categoryName) }}<template v-if="item.tracking && item.episodes"> · {{ fmt.progress({ n: item.watched }) }} / {{ item.episodes }}</template></small>
						<div :class="$style.actions">
							<button v-if="item.unread && selected === 'alerts'" class="_textButton" :disabled="busy" @click="read(item)">{{ i18n.ts._watchlist.read }}</button>
							<button v-if="!planned && item.tracking && item.watched < item.episodes" class="_textButton" :disabled="progressLoading || savingProgress" @click="advance(item)">{{ fmt.calendarContinue({ n: item.watched + 1 }) }}</button>
							<MkA class="_link" :to="topicPath(!planned && item.episodes ? episodeTag(item.tag, Math.min(item.watched + 1, item.episodes)) : item.tag)">{{ kp.discussion }}</MkA>
						</div>
					</div>
					<button class="_button" :aria-label="item.title + ' · ' + (item.enabled ? kp.bellOn : kp.bellOff)" :aria-pressed="item.enabled" :disabled="busy" @click="toggle(item)">
						<i class="ti" :class="item.enabled ? 'ti-bell' : 'ti-bell-off'" aria-hidden="true"></i>
					</button>
				</article>
			</section>
			<small :class="$style.hint"><i class="ti ti-info-circle" aria-hidden="true"></i> {{ kp.calendarHelp }}</small>
		</template>
	</div>
</PageWithHeader>
</template>

<script setup lang="ts">
import { catalogueName } from '@/utility/interest-directory.js';
import { computed, ref, watch } from 'vue';
import { lang } from '@@/js/config.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { useWorkCalendar } from '@/composables/use-work-calendar.js';
import { refreshProgress, saveProgress, watchlist, watchFailed, savingProgress, progressLoading } from '@/composables/use-watchlist.js';
import { calendarWeek, calendarEvents } from '@/utility/work-calendar.js';
import type { CalendarItem } from '@/utility/work-calendar.js';
import { episodeTag } from '@/utility/watchlist.js';
import { topicPath } from '@/utility/community-topics.js';
import { calendarLabel, unreadLabels } from './kuping-calendar-label.js';
import XCover from './kuping-cover.vue';
import feed from './community-feed.module.scss';

const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const { result, items, unread, failed, busy, read, toggle, markAllRead, load } = useWorkCalendar();
const weekday = new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' });
const props = defineProps<{ tab?: string }>();
const selected = ref('');
watch(() => props.tab, tab => {
	selected.value = tab === 'alerts' || tab === 'shelf' ? tab : '';
}, { immediate: true });
const week = ref(0);
const days = computed(() => result.value ? calendarWeek(result.value.today, week.value) : []);
const monthFormat = new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'long', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
const month = computed(() => {
	const first = monthFormat.format(new Date(days.value[0]));
	const last = monthFormat.format(new Date(days.value[6]));
	return first === last ? first : first + ' – ' + last;
});
const events = computed(() => calendarEvents(items.value, days.value));
const scheduled = computed(() => new Set(events.value.map(event => event.day)));
const preview = computed(() => !selected.value && week.value === 0 && !events.value.length && items.value.length > 0);
const rows = computed(() => {
	if (preview.value || selected.value === 'alerts' || selected.value === 'shelf') {
		const shelf = selected.value === 'alerts' ? unread.value : items.value;
		return (preview.value ? shelf.slice(0, 3) : shelf).map(item => {
			if (selected.value === 'alerts') return { item, day: '', key: item.id, planned: item.unread.includes('plan:'), label: unreadLabels(item) };
			const dates = calendarEvents([item]);
			const event = dates.find(e => e.day >= result.value!.today) ?? dates.at(-1);
			return { item, day: '', key: item.id, planned: event?.kind === 'plan', label: event ? event.day + ' · ' + calendarLabel(item, event.kind, event.n) : kp.calendarUnknown };
		});
	}
	return events.value.filter(e => !selected.value || e.day === selected.value)
		.map(e => ({ day: e.day, item: e.item, key: e.item.id + e.kind + e.n, planned: e.kind === 'plan', label: calendarLabel(e.item, e.kind, e.n) }));
});

const groups = computed(() => {
	const grouped = new Map<string, (typeof rows.value)[number][]>();
	for (const row of rows.value) {
		const entries = grouped.get(row.day);
		if (entries) entries.push(row);
		else grouped.set(row.day, [row]);
	}
	return Array.from(grouped, ([day, entries]) => ({ day, rows: entries }));
});

function move(delta: number) {
	week.value += delta;
	selected.value = '';
}

function goToday() {
	week.value = 0;
	selected.value = result.value?.today ?? '';
}

function retry() {
	void refreshProgress();
	void load();
}

async function advance(item: CalendarItem) {
	await refreshProgress();
	const current = watchlist.value?.get(item.tag);
	if (!watchFailed.value && current && current.watched === item.watched && current.watched < item.episodes) {
		await saveProgress(item.tag, { ...current, watched: current.watched + 1 });
	}
	await load();
}

definePage(() => ({ title: kp.calendarTitle, icon: 'ti ti-calendar-event' }));
</script>

<style module lang="scss">
.card {
	padding: clamp(12px, 3vw, 22px);
	small { display: block; line-height: 1.6; font-size: 13px; opacity: .85; }
	.nav button { font-size: 14px; }
	button { min-height: 42px; }
}
.nav, .actions { display: flex; align-items: center; }
.nav {
	gap: 4px;
	font-size: 16px;
	button { min-width: 40px; }
	strong { margin-right: auto; overflow-wrap: anywhere; }
	button:nth-child(3) { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); border-radius: 24px; padding-inline: 12px; }
}
.week {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: clamp(3px, .7vw, 8px);
	margin-block: 8px 14px;
	button { background: var(--MI_THEME-bg); border-radius: 10px; padding: 6px 0; overflow-wrap: anywhere; }
	strong { display: block; margin-block: 4px; font-size: 18px; }
	span { display: block; width: 5px; height: 5px; margin: auto; border-radius: 50%; }
	.dot { background: currentColor; }
	[aria-current] { color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); }
	[aria-pressed=true] { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); }
}
.filters.filters {
	justify-content: flex-start;
	gap: 6px;
	min-height: 40px;
	button { font-size: 14px; padding-inline: 12px; border-radius: 22px; }
	button[aria-pressed=true] { background: var(--MI_THEME-accentedBg); &::after { display: none; } }
}
.quiet {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 8px;
	font-size: 14px;
	color: var(--home-muted, var(--MI_THEME-fg));
	border-top: 1px solid var(--MI_THEME-divider);
	margin-top: 12px;
	padding-top: 12px;
}
@media (max-width: 480px) {
	.filters.filters {
		justify-content: space-between;
		gap: 2px;
		button { padding-inline: 5px; font-size: 13px; }
	}
	.nav { font-size: 14px; }
}
.date {
	display: flex;
	align-items: center;
	font-weight: 600;
	gap: 8px;
	i { color: var(--MI_THEME-accent); }
	span, button { margin-left: auto; font-size: 14px; }
}
.hint { padding-inline: 14px; color: var(--home-muted, var(--MI_THEME-fg)); }
.row {
	display: grid;
	grid-template-columns: clamp(54px, 12%, 68px) minmax(0, 1fr) 42px;
	gap: 12px;
	align-items: center;
	padding-block: 16px;
	& + & { border-top: 1px solid var(--MI_THEME-divider); }
	&:last-child { padding-bottom: 0; }
	overflow-wrap: anywhere;
	strong { display: block; margin-block: 5px; }
	> button { font-size: 19px; border-radius: 50%; background: var(--MI_THEME-bg); }
	> button[aria-pressed=true] { background: var(--MI_THEME-accentedBg); }
	[aria-pressed=true], small:first-of-type { color: var(--MI_THEME-accent); }
}
.actions { flex-wrap: wrap; column-gap: 14px; font-size: 14px; a { display: inline-flex; min-height: 42px; align-items: center; } }
.empty { padding: 36px 10px; text-align: center; i { font-size: 32px; color: var(--MI_THEME-accent); } }
</style>
