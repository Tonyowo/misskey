<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkA :to="to" :class="[layout.row, layout.link]">
	<XDiscoveryCover :class="$style.thumb" :src="image" :icon="icon" lazy/>
	<span :class="$style.copy">
		<strong class="_nowrap">{{ title }}</strong>
		<small class="_nowrap"><slot/></small>
	</span>
	<i class="ti ti-chevron-right" aria-hidden="true"></i>
</MkA>
</template>

<script lang="ts" setup>
import XDiscoveryCover from './discovery-cover.vue';
import layout from './library/library.module.scss';

defineProps<{ to: string; title: string; image?: string | null; icon: string }>();
</script>

<style lang="scss" module>
.thumb {
	display: grid;
	place-items: center;
	width: 53px;
	height: 53px;
	object-fit: cover;
	background: var(--MI_THEME-bg);
	border-radius: 12px;
}

.copy {
	flex: 1;
	min-width: 0;
	display: grid;
	gap: 6px;
	small { font-size: .93rem; opacity: .78; }
}
</style>
