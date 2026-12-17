<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" appear>
	<div :class="$style.root" class="_gaps" :role="type === 'error' ? 'alert' : 'status'">
		<img v-if="type === 'empty' && instance.infoImageUrl" :src="instance.infoImageUrl" alt="" draggable="false" :class="$style.img"/>
		<i v-else-if="type === 'empty'" class="ti ti-compass" :class="$style.icon" aria-hidden="true"></i>
		<img v-if="type === 'notFound' && instance.notFoundImageUrl" :src="instance.notFoundImageUrl" alt="" draggable="false" :class="$style.img"/>
		<i v-else-if="type === 'notFound'" class="ti ti-eye-off" :class="$style.icon" aria-hidden="true"></i>
		<img v-if="type === 'error' && instance.serverErrorImageUrl" :src="instance.serverErrorImageUrl" alt="" draggable="false" :class="$style.img"/>
		<i v-else-if="type === 'error'" class="ti ti-refresh" :class="$style.icon" aria-hidden="true"></i>

		<div :class="$style.message">{{ props.text ?? (type === 'empty' ? i18n.ts._communityEditor.empty : type === 'notFound' ? i18n.ts.notFound : type === 'error' ? i18n.ts._communityEditor.failed : null) }}</div>
		<slot></slot>
	</div>
</Transition>
</template>

<script lang="ts" setup>
import {} from 'vue';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';

const props = defineProps<{
	type: 'empty' | 'notFound' | 'error';
	text?: string;
}>();
</script>

<style lang="scss" module>
.root {
	position: relative;
	text-align: center;
	padding: 48px 22px;
	overflow-wrap: anywhere;
}

.message {
	color: var(--MI_THEME-fgTransparentWeak, var(--MI_THEME-fg));
	line-height: 1.65;
}

.img {
	vertical-align: bottom;
	max-width: 100%;
	max-height: 128px;
	margin: auto auto 16px;
	border-radius: 16px;
}

.icon {
	font-size: 30px;
	margin: 0 auto;
}
</style>
