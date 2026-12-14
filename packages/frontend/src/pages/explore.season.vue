<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="deck.cards.length || (showEvent && deck.eventTitle)" class="_gaps">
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
	<MkA v-if="showEvent && deck.eventTitle" to="/explore#events" class="_panel" :class="$style.event">
		<i class="ti ti-calendar" aria-hidden="true"></i>
		<strong>{{ i18n.ts._communityGrowth.events }}</strong>
		<span class="_nowrap">{{ deck.eventTitle }}</span>
		<i class="ti ti-chevron-right" aria-hidden="true"></i>
	</MkA>
</div>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, onMounted, shallowRef } from 'vue';
import { i18n } from '@/i18n.js';
import { seasonHighlights } from '@/utility/community-growth.js';
import { misskeyApi } from '@/utility/misskey-api.js';

defineProps<{ showEvent?: boolean }>();

const labels = i18n.ts._communitySeason;
const deck = shallowRef(seasonHighlights([]));
let active = false;
let generation = 0;

async function refresh() {
	if (active) return;
	active = true;
	const request = ++generation;
	const events = await misskeyApi('announcements', { communityEvents: true, isActive: true, limit: 50 }).catch(() => []);
	if (request === generation) deck.value = seasonHighlights(events);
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
.event {
	display: flex;
	gap: 10px;
	align-items: center;
	padding: 12px 16px;
	min-height: 44px;
	box-sizing: border-box;

	strong {
		flex-shrink: 0;
		color: var(--MI_THEME-accent);
	}

	span {
		flex: 1;
		min-width: 0;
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
		color: var(--MI_THEME-fgTransparentWeak);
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
.game { --tint: var(--MI_THEME-renote); }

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
