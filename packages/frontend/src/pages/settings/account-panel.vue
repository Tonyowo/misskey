<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section :class="$style.panel">
	<div :class="[feed.bar, $style.bar]">
		<button type="button" class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
		<strong class="_nowrap">{{ title }}</strong>
		<button type="button" class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
	</div>
	<div :class="[$style.content, preferences && ui.fields, preferences && $style.padded]"><slot/></div>
</section>
</template>

<script lang="ts" setup>
import ui from '../tools.module.scss';
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';
import * as os from '@/os.js';
import feed from '@/pages/community-feed.module.scss';

const props = defineProps<{ title: string; securityChild?: boolean; preferences?: boolean }>();
const router = useRouter();

function back() {
	if (router === mainRouter && window.history.state?.fromSettingsEntry) window.history.back();
	else router.replace(props.securityChild ? '/settings/security' : '/settings');
}

function menu(ev: MouseEvent) {
	os.popupMenu([
		{ text: i18n.ts.settings, to: '/settings' },
		...props.preferences ? [
			{ text: i18n.ts._communityPreferences.notify, to: '/settings/notifications' },
			{ text: i18n.ts.sounds, to: '/settings/sounds' },
			{ text: i18n.ts._communityPreferences.appearance, to: '/settings/theme' },
			{ text: i18n.ts._communityPreferences.reading, to: '/settings/preferences' },
			{ text: i18n.ts._communityPreferences.advanced, to: '/settings/other' },
		] : [
			{ text: i18n.ts._communityAccount.security, to: '/settings/security' },
			{ text: i18n.ts.privacy, to: '/settings/privacy' },
			{ text: i18n.ts.email, to: '/settings/email' },
			{ text: i18n.ts._communityAccount.accounts, to: '/settings/accounts' },
		],
	].filter(item => item.text !== props.title).map(item => ({ ...item, type: 'link' as const })), ev.currentTarget as HTMLElement);
}
</script>

<style lang="scss" module>
.panel {
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
	box-shadow: var(--home-shadow);
	overflow-wrap: anywhere;
}

div.bar {
	max-width: none;
	min-height: 64px;
	border-radius: var(--MI-radius) var(--MI-radius) 0 0;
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
