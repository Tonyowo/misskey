<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<button class="_button" :class="$style.toggle" :aria-expanded="shown" @click="shown = !shown">
	<i class="ti" :class="shown ? 'ti-eye' : 'ti-eye-off'" aria-hidden="true"></i>
	{{ shown ? kp.foldSpoiler : kp.revealSpoiler }}
</button>
<p v-if="shown">{{ body }}</p>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{ body: string }>();
const kp = i18n.ts._kuping;
const shown = ref(false);
watch(() => props.body, () => shown.value = false);
</script>

<style lang="scss" module>
.toggle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin-block: 6px;
	min-height: 36px;
	padding-inline: 14px;
	border-radius: 18px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-size: 14px;
}
</style>
