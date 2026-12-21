<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<aside v-if="item" :key="item.id" class="_panel" :class="[$style.notice, { [$style.global]: !home, [$style.warning]: item.icon === 'warning', [$style.error]: item.icon === 'error' }]" :aria-label="i18n.ts.announcements">
	<div :class="$style.row">
		<button type="button" class="_button" :class="$style.title" :aria-expanded="expanded" @click="expanded = !expanded">
			<i class="ti" :class="item.icon === 'error' ? 'ti-alert-octagon' : item.icon === 'warning' ? 'ti-alert-triangle' : 'ti-speakerphone'" aria-hidden="true"></i>
			<strong>{{ item.title }}</strong>
			<i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
		</button>
		<button v-if="items.length > 1" type="button" class="_button" :aria-label="i18n.ts.next + ' ' + (index + 1) + '/' + items.length" @click="next">{{ index + 1 }}/{{ items.length }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
		<button type="button" class="_button" :disabled="pendingAnnouncementReads.has(item.id)" :aria-label="i18n.ts._communityGuide.markRead" :title="i18n.ts._communityGuide.markRead" @click="acknowledgeAnnouncement(item)"><i class="ti ti-x" aria-hidden="true"></i></button>
	</div>
	<div v-if="expanded" :class="$style.body">
		<Mfm :text="item.text" class="_selectable"/>
		<img v-if="item.imageUrl && !prefer.s.dataSaver.media" :src="item.imageUrl" alt="" referrerpolicy="no-referrer"/>
		<div :class="$style.links">
			<MkA to="/announcements" :aria-label="i18n.ts.announcements" :title="i18n.ts.announcements"><i class="ti ti-list-details" aria-hidden="true"></i> {{ i18n.ts._communityGuide.news }}</MkA>
			<MkA class="_link" :to="'/announcements/' + item.id">{{ i18n.ts.details }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</div>
	</div>
</aside>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { acknowledgeAnnouncement, pendingAnnouncementReads, noticePlacement } from '@/utility/announcement-read.js';

const props = defineProps<{ home?: boolean; deck?: boolean }>();
const expanded = ref(false);
const selected = ref<string>();
const items = computed(() => ($i?.unreadAnnouncements ?? []).filter(row => {
	const placement = noticePlacement(row);
	return placement === (props.home ? 'home' : 'global') || (props.deck && placement === 'home');
}).sort((a, b) => Number(b.icon === 'error') - Number(a.icon === 'error') || b.createdAt.localeCompare(a.createdAt)));
const index = computed(() => Math.max(0, items.value.findIndex(row => row.id === selected.value)));
const item = computed(() => items.value[index.value]);
watch(() => item.value?.id, () => expanded.value = false);

function next() {
	selected.value = items.value[(index.value + 1) % items.value.length].id;
}
</script>

<style lang="scss" module>
.notice {
	--notice-color: var(--MI_THEME-accent);
	margin-bottom: var(--home-gap, 12px);
	background: color-mix(in srgb, var(--notice-color) 9%, var(--MI_THEME-panel));
	color: var(--MI_THEME-fg);
	border-radius: var(--MI-radius);
	box-shadow: var(--home-shadow);
}

.global {
	flex: none;
	max-width: var(--home-width, 740px);
	margin: 0 auto;
	width: 100%;
}

.warning { --notice-color: var(--MI_THEME-warn); }
.error { --notice-color: var(--MI_THEME-error); }

.row {
	display: flex;
	align-items: center;
	padding-inline: 4px;
	font-size: .92rem;

	> * {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		min-width: 44px;
		gap: 3px;
		border-radius: var(--MI-radius);
		&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -3px; }
	}
	.title {
		flex: 1;
		min-width: 0;
		padding-inline: 10px;
		justify-content: flex-start;
		gap: 9px;
		strong { overflow-wrap: anywhere; text-align: start; padding-block: 8px; }
		&[aria-expanded="false"] strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
		> i:first-child { color: var(--notice-color); font-size: 1.2rem; }
	}
}

.links {
	display: flex;
	align-items: center;
	justify-content: space-between;
	a { padding-block: 10px; }
}

.body {
	display: grid;
	gap: 10px;
	padding: 12px 16px 16px;
	border-top: 1px solid var(--MI_THEME-divider);
	overflow-wrap: anywhere;
	max-height: 40dvh;
	overflow: auto;
	img { max-width: 100%; max-height: 25dvh; }
}
</style>
