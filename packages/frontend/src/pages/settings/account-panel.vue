<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section :class="$style.panel">
	<div :class="[feed.bar, $style.bar]">
		<button type="button" class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
		<strong class="_nowrap">{{ title }}</strong>
		<span aria-hidden="true"></span>
	</div>
	<div :class="[$style.content, preferences && ui.fields, preferences && $style.padded]"><slot/></div>
</section>
</template>

<script lang="ts" setup>
import ui from '../tools.module.scss';
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';
import feed from '@/pages/community-feed.module.scss';

const props = defineProps<{ title: string; securityChild?: boolean; preferences?: boolean }>();
const router = useRouter();

function back() {
	if (router === mainRouter && window.history.state?.fromSettingsEntry) window.history.back();
	else router.replace(props.securityChild ? '/settings/security' : '/settings');
}
</script>

<style lang="scss" module>
.panel {
	background: var(--MI_THEME-panel);
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
	box-shadow: var(--home-shadow);
	overflow-wrap: anywhere;
}

div.bar {
	position: sticky;
	top: var(--MI-stickyTop, 0px);
	z-index: 2;
	max-width: none;
	min-height: 58px;
	border-radius: 0;
	border-bottom: 1px solid var(--MI_THEME-divider);
}

.content {
	padding: 12px 26px 32px;
	&.padded { padding-top: 26px; }
}

@media (max-width: 710px) {
	.panel { border-radius: 0; min-height: 100cqh; }
	div.bar { min-height: 56px; border-radius: 0; }
	.content { padding-inline: 17px; }
}
</style>
