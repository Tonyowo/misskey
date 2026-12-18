<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<div v-for="item in entries" :key="item.icon" :class="$style.entry">
		<i :class="['ti', item.icon]" aria-hidden="true"></i>
		<div>
			<b>{{ item.title }}</b>
			<div>{{ item.description }}</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import { isAvailableBasicTimeline } from '@/timelines.js';

const entries = [
	{ icon: 'ti-home', title: i18n.ts._community.following, description: i18n.ts._timelineDescription.home, visible: isAvailableBasicTimeline('home') },
	{ icon: 'ti-sparkles', title: i18n.ts._community.recommended, description: i18n.ts._firstSteps.feed, visible: true },
	{ icon: 'ti-planet', title: i18n.ts._community.local, description: i18n.ts._timelineDescription.local, visible: isAvailableBasicTimeline('local') },
	{ icon: 'ti-compass', title: i18n.ts._community.discover, description: i18n.ts._firstSteps.interests, visible: true },
].filter(item => item.visible);
</script>

<style lang="scss" module>
.entry {
	display: flex;
	gap: 12px;
	text-align: start;
	line-height: 1.6;

	> i {
		color: var(--MI_THEME-accent);
		font-size: 1.3em;
		margin-top: 3px;
	}
}
</style>
