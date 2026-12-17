<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkA :to="to" :class="[layout.row, layout.link]">
	<img v-if="image && !prefer.s.dataSaver.media" :class="$style.thumb" :src="image" alt="" referrerpolicy="no-referrer" loading="lazy"/>
	<span v-else :class="$style.thumb"><i :class="icon" aria-hidden="true"></i></span>
	<span :class="$style.copy">
		<strong class="_nowrap">{{ title }}</strong>
		<small class="_nowrap"><slot/></small>
	</span>
	<i class="ti ti-chevron-right" aria-hidden="true"></i>
</MkA>
</template>

<script lang="ts" setup>
import layout from './library/library.module.scss';
import { prefer } from '@/preferences.js';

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
