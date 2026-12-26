<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<svg v-tooltip="label" :class="[$style.icon, $style[kind]]" viewBox="0 0 24 24" :role="description ? 'button' : 'img'" :aria-label="label" :tabindex="description ? 0 : undefined" @click="show" @keydown.enter="show" @keydown.space="show">
	<path v-if="kind === 'staff'" fill="currentColor" d="M12 1 22 5v6c0 6-5 10-10 12C7 21 2 17 2 11V5Z"/>
	<path v-else fill="currentColor" d="M9 2.5Q12 -1 15 2.5Q19 1.8 19.9 6Q24 7.3 22 12Q24 16.7 19.9 18Q19 22.2 15 21.5Q12 25 9 21.5Q5 22.2 4.1 18Q0 16.7 2 12Q0 7.3 4.1 6Q5 1.8 9 2.5Z"/>
	<path d="m7.4 12.2 3 3 6.3-6.6" fill="none" stroke="white" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { entities } from 'misskey-js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { displayVerification } from '@/utility/verification-description.js';

const props = defineProps<{
	kind: NonNullable<entities.UserLite['verification']>['kind'] | 'staff';
	description?: string;
}>();
const label = computed(() => props.kind === 'staff' ? i18n.ts._team.title : [i18n.ts._accountVerification[props.kind], props.description].filter(Boolean).join(' · '));

function show(event: Event) {
	if (!props.description) return;
	event.preventDefault();
	event.stopPropagation();
	if (props.kind === 'personal') {
		void os.alert({ type: 'info', title: i18n.ts._accountVerification.personal, text: displayVerification(props.kind, props.description), plainText: true });
	} else {
		void os.alert({ type: 'info', text: label.value, plainText: true });
	}
}
</script>

<style lang="scss" module>
.icon {
	flex: none;
	width: 1.18em;
	height: 1.18em;
	vertical-align: -.21em;
}
.personal { color: #159bed; }
.organization { color: #e59b08; }
.official { color: #ff648c; }
.staff { color: #ef4444; }
</style>
