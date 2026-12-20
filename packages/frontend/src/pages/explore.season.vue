<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="showEvent && !topicsOnly && (deck.eventTitle || rows.length)" :class="$style.discovery">
	<MkA v-if="deck.eventTitle" to="/explore#events" class="_panel" :class="$style.event">
		<img v-if="deck.eventImage" :src="deck.eventImage" alt="" referrerpolicy="no-referrer"/>
		<i v-else class="ti ti-calendar" aria-hidden="true"></i>
		<div>
			<span><i class="ti ti-calendar" aria-hidden="true"></i> {{ layout.eventLabel }}</span>
			<strong class="_nowrap">{{ deck.eventTitle }}</strong>
			<small v-if="description" class="_nowrap">{{ description }}</small>
		</div>
		<i class="ti ti-chevron-right" aria-hidden="true"></i>
	</MkA>
	<section v-if="rows.length" class="_panel" :class="$style.discussions">
		<header>
			<strong>{{ layout.nowDiscussing }}</strong>
			<MkA to="/explore#topics">{{ layout.allTopics }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</header>
		<div v-if="rows.every(row => !row.subtitle)" :class="$style.tags">
			<MkA v-for="row in rows" :key="row.to" :to="row.to" class="_nowrap">#{{ row.tag }}</MkA>
		</div>
		<MkA v-for="row in rows" v-else :key="row.to" :to="row.to" :class="$style.row">
			<img v-if="row.imageUrl" :src="row.imageUrl" alt="" loading="lazy" referrerpolicy="no-referrer"/>
			<i v-else :class="row.icon" aria-hidden="true"></i>
			<div>
				<strong class="_nowrap">{{ row.tag || row.title }}</strong>
				<small v-if="row.tag && (row.title !== row.tag || row.subtitle)" class="_nowrap">{{ row.title !== row.tag ? row.title : row.subtitle }}</small>
			</div>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</section>
</div>
<div v-else-if="!showEvent && deck.cards.length">
	<section v-if="deck.cards.length" class="_panel" :class="$style.season">
		<h2>{{ labels.title }}</h2>
		<div :class="$style.grid">
			<MkA v-for="card in deck.cards" :key="card.key" :to="card.to" :class="[$style.card, $style[card.key]]">
				<i :class="card.icon" aria-hidden="true"></i>
				<span>{{ labels[card.key] }}</span>
				<strong class="_nowrap" :title="card.title">{{ card.title }}</strong>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</div>
		<small>{{ labels.spoiler }}</small>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, onActivated, onDeactivated, onMounted, shallowRef } from 'vue';
import { i18n } from '@/i18n.js';
import { topicPath } from '@/utility/community-topics.js';
import { discoveryTopics, seasonHighlights } from '@/utility/community-growth.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const props = defineProps<{ showEvent?: boolean; topicsOnly?: boolean; trends?: string[] }>();
const emit = defineEmits<{ topics: [groups: ReturnType<typeof discoveryTopics>] }>();
const description = ref('');
const layout = i18n.ts._communityLayout;

const labels = i18n.ts._communitySeason;
const deck = shallowRef(seasonHighlights([]));
const rows = computed(() => {
	type Row = Omit<typeof deck.value.cards[number], 'key' | 'icon'> & { icon: string; subtitle: string };
	const items = new Map<string, Row>(deck.value.cards.map(card => [card.to, { ...card, subtitle: labels[card.key] }]));
	for (const tag of props.trends ?? []) {
		const to = topicPath(tag);
		if (!items.has(to) && !deck.value.cards.some(card => card.tag === tag)) {
			items.set(to, { to, tag, title: tag, subtitle: '', icon: 'ti ti-hash', imageUrl: null });
		}
	}
	return Array.from(items.values()).slice(0, 3);
});
let active = false;
let generation = 0;

async function refresh() {
	if (active) return;
	active = true;
	const request = ++generation;
	const events = await misskeyApi('announcements', { communityEvents: true, isActive: true, limit: 50 }, undefined, AbortSignal.timeout?.(10000)).catch(() => []);
	if (request !== generation) return;
	deck.value = seasonHighlights(events);
	if (props.showEvent) emit('topics', discoveryTopics(events));
	const event = events.find(item => item.id === deck.value.eventId);
	description.value = event?.text.split('\n', 1)[0].trim() ?? '';
}

onMounted(refresh);
onActivated(refresh);
onDeactivated(() => {
	active = false;
	generation++;
	deck.value = seasonHighlights([]);
});
</script>

<style lang="scss" module>
.discovery {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: var(--home-gap, 16px);

	> * { box-shadow: var(--home-shadow); }
	strong, small { display: block; }
	small { color: var(--home-ink, var(--MI_THEME-fg)); }
}

.event, .row {
	display: grid;
	align-items: center;
	grid-template-columns: 40.2% minmax(0, 1fr) auto;
	gap: 24px;

	> img, > i:first-child {
		display: grid;
		place-items: center;
		width: 100%;
		height: 143px;
		object-fit: cover;
		font-size: 28px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
}

.event {
	overflow: hidden;
	padding-right: 22px;
	background: color-mix(in srgb, var(--MI_THEME-accentedBg) 72%, var(--MI_THEME-panel));
	span { font-size: .93rem; color: var(--MI_THEME-accent); }
	strong { font-size: 1.57rem; margin-block: 7px; }
	small { font-size: 1rem; }
}

html[data-color-scheme=dark] .event {
	background: var(--MI_THEME-panel);
}

.tags {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	a {
		max-width: 100%;
		box-sizing: border-box;
		padding: 0 14px;
		line-height: 36px;
		border-radius: 20px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		&:hover { background: var(--MI_THEME-buttonHoverBg); text-decoration: none; }
	}
}

.discussions {
	padding: 8px 22px 16px;

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 44px;
		font-size: 1.14rem;
		margin-bottom: 2px;

		a {
			line-height: 44px;
			font-size: .93rem;
			color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		}
	}
}

.row {
	grid-template-columns: 55px minmax(0, 1fr) auto;
	min-height: 75px;
	gap: 14px;

	> img, > i:first-child {
		height: 55px;
		border-radius: 11px;
	}

	small {
		margin-top: 6px;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	}
}

@media (max-width: 600px) {
	.event {
		gap: 12px;
		grid-template-columns: 39.4% minmax(0, 1fr) auto;
		padding-right: 12px;
		> img, > i:first-child { height: 122px; }
		strong { font-size: 1.14rem; }
		small, span { font-size: .86rem; }
	}

	.discussions {
		padding: 6px 16px 16px;
		header { font-size: 1.07rem; }
	}
}

.season {
	container-type: inline-size;
	padding: 16px;

	h2 {
		margin: 0 0 12px;
		font-size: 1.05em;
	}

	small {
		display: block;
		margin-top: 10px;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	}
}

.grid {
	display: grid;
	grid-auto-flow: column;
	grid-auto-columns: minmax(0, 1fr);
	gap: 8px;
}

.anime { --tint: var(--MI_THEME-link); }
.art { --tint: var(--MI_THEME-love); }
.game { --tint: var(--MI_THEME-success); }

.card {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr) auto;
	gap: 8px;
	align-items: center;
	padding: 14px 12px;
	border-radius: 12px;
	background: color-mix(in srgb, var(--tint) 10%, var(--MI_THEME-panel));

	> i:first-child {
		font-size: 1.3em;
		color: color-mix(in srgb, var(--tint) 75%, var(--MI_THEME-fg));
	}

	> span {
		font-size: 0.85em;
	}

	> strong {
		grid-row: 2;
		grid-column: 1 / -1;
	}

	&:hover, &:focus-visible {
		text-decoration: none;
		box-shadow: inset 0 0 0 2px var(--tint);
	}
}

@container (max-width: 500px) {
	.grid {
		grid-auto-flow: row;
	}

	.card {
		grid-template-columns: auto auto minmax(0, 1fr) auto;
		padding-block: 12px;

		> strong {
			grid-area: auto;
		}
	}
}
</style>
