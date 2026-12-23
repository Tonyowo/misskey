<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.filters" role="group" :aria-label="labels.kind">
	<button class="_button" :aria-pressed="!kind" @click="kind = undefined">{{ i18n.ts.all }}</button>
	<button v-for="item in kinds" :key="item" class="_button" :aria-pressed="kind === item" @click="kind = item">{{ item === 'art' ? labels.illustration : labels[item] }}</button>
</div>
</template>

<script lang="ts" setup>
import type { ArtKind } from './portfolio.js';
import { kinds } from './portfolio.js';
import { i18n } from '@/i18n.js';

const labels = i18n.ts._portfolio;
const kind = defineModel<ArtKind>();
</script>

<style lang="scss" module>
.filters {
	display: flex;
	gap: 4px;
	flex-wrap: wrap;
	padding-block: 3px;
	button {
		flex: none;
		min-height: 38px;
		padding-inline: 11px;
		font-size: .92em;
		border-radius: 24px;
		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: 600;
		}
		&:focus-visible { outline-offset: -2px; }
	}
}
</style>
