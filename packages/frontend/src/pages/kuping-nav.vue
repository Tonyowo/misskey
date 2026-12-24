<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<nav :class="$style.nav" :aria-label="kp.name">
	<button v-if="current !== 'discover'" class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
	<div :class="$style.links">
		<template v-for="item in links" :key="item.key">
			<span v-if="current === item.key" aria-current="page">{{ item.title }}</span>
			<MkA v-else :to="item.path">{{ item.title }}</MkA>
		</template>
	</div>
	<slot/>
</nav>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';

defineProps<{ current: 'discover' | 'library' | 'calendar' }>();
const kp = i18n.ts._kuping;
const router = useRouter();
const links = [
	{ key: 'discover', title: kp.explore, path: '/works' },
	{ key: 'library', title: kp.library, path: '/works/library' },
	{ key: 'calendar', title: kp.calendarTitle, path: '/works/calendar' },
];

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace('/works');
}
</script>

<style lang="scss" module>
.nav {
	position: relative;
	display: flex;
	align-items: center;
	max-width: var(--home-width, 740px);
	margin-inline: auto;
	background: var(--MI_THEME-panel);
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
	padding-inline: 46px;
	box-sizing: border-box;
	> button {
		position: absolute;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		font-size: 18px;
	}
	> button:first-child { left: 0; }
	> button:last-child { right: 0; left: auto; }
}

.links {
	display: flex;
	justify-content: safe center;
	overflow-x: auto;
	scrollbar-width: none;
	width: 100%;
	> * {
		position: relative;
		display: grid;
		place-items: center;
		min-height: 54px;
		padding-inline: clamp(7px, 2vw, 20px);
		text-align: center;
		line-height: 1.25;
		overflow-wrap: anywhere;
		&:hover { text-decoration: none; color: var(--MI_THEME-accent); }
	}
	[aria-current] {
		color: var(--MI_THEME-accent);
		font-weight: 600;
		&::after {
			content: '';
			position: absolute;
			bottom: 0;
			width: 32px;
			height: 3px;
			border-radius: 3px;
			background: var(--MI_THEME-brand, var(--MI_THEME-accent));
		}
	}
}

@media (max-width: 600px) {
	.nav { border-radius: 0; padding-inline: 44px; }
	.links > * { padding-inline: 5px; min-height: 46px; font-size: clamp(12px, 3.6vw, 14px); }
}
</style>
