<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer">
		<MkA v-for="item in games" :key="item.to" :to="item.to" :class="ui.row">
			<i class="ti" :class="item.icon" aria-hidden="true"></i>
			<span>{{ item.title }}</span>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import ui from '@/pages/settings/account.module.scss';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';

const games = [
	{ to: '/reversi', icon: 'ti-grid-dots', title: i18n.ts._reversi.reversi },
	{ to: '/bubble-game', icon: 'ti-circles', title: i18n.ts.bubbleGame },
	{ to: '/clicker', icon: 'ti-hand-click', title: i18n.ts._communityTools.click },
	{ to: '/play', icon: 'ti-palette', title: i18n.ts._communityTools.play },
];

definePage(() => ({
	title: i18n.ts._communityTools.games,
	icon: 'ti ti-device-gamepad',
}));
</script>
