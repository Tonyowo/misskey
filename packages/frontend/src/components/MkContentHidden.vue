<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.row">
	<span><i class="ti ti-eye-off" aria-hidden="true"></i> {{ labels.hidden }}</span>
	<button class="_textButton" type="button" @click.stop="emit('reveal')">{{ labels.showOnce }}</button>
	<button class="_textButton" type="button" @click.stop="undoHide(rule)">{{ labels.undo }}</button>
</div>
</template>

<script lang="ts" setup>
import type { HideRule } from '@/utility/temporary-hide.js';
import { undoHide } from '@/utility/hide-actions.js';
import { i18n } from '@/i18n.js';

defineProps<{ rule: HideRule }>();
const emit = defineEmits<{ reveal: [] }>();
const labels = i18n.ts._communitySafety;
</script>

<style lang="scss" module>
.row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px;
	padding: 4px 12px;
	font-size: .9em;

	span {
		flex: 1;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	}

	button {
		min-width: 44px;
		min-height: 44px;
	}
}
</style>
