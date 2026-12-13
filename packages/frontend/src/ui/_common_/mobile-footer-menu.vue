<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="communityNavigation" ref="rootEl" :class="$style.root">
	<button v-for="item in primaryItems" :key="item.key" v-tooltip="item.label" type="button" class="_button" :class="[$style.item, { [$style.post]: item.key === 'publish' }]" :aria-label="item.label" :aria-current="isActive(item.key) ? 'page' : undefined" :aria-expanded="item.key === 'menu' ? drawerMenuShowing : item.key === 'widgets' ? widgetsShowing : undefined" @click="item.action">
		<div :class="$style.itemInner">
			<i aria-hidden="true" :class="[$style.itemIcon, item.icon]"></i>
			<span v-if="item.key === 'notifications' && $i?.hasUnreadNotification" :class="$style.itemIndicator">
				<span class="_indicateCounter" :class="$style.itemIndicateValueIcon">{{ $i.unreadNotificationsCount > 99 ? '99+' : $i.unreadNotificationsCount }}</span>
			</span>
			<i v-else-if="item.key === 'menu' && menuIndicated" aria-hidden="true" :class="$style.itemIndicator" class="_indicatorCircle"></i>
		</div>
	</button>
</div>
<div v-else ref="legacyRootEl" :class="$style.root">
	<button :class="$style.item" class="_button" @click="drawerMenuShowing = true">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-menu-2"></i><span v-if="menuIndicated" :class="$style.itemIndicator" class="_blinkingIndicator"><i class="_indicatorCircle"></i></span>
		</div>
	</button>

	<button :class="$style.item" class="_button" @click="mainRouter.push('/')">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-home"></i>
		</div>
	</button>

	<button :class="$style.item" class="_button" @click="mainRouter.push('/my/notifications')">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-bell"></i>
			<span v-if="$i?.hasUnreadNotification" :class="$style.itemIndicator" class="_blinkingIndicator">
				<span class="_indicateCounter" :class="$style.itemIndicateValueIcon">{{ $i.unreadNotificationsCount > 99 ? '99+' : $i.unreadNotificationsCount }}</span>
			</span>
		</div>
	</button>

	<button :class="$style.item" class="_button" @click="widgetsShowing = true">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-apps"></i>
		</div>
	</button>

	<button :class="[$style.item, $style.post]" class="_button" @click="os.post()">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-pencil"></i>
		</div>
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, useTemplateRef, watch } from 'vue';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { mainRouter } from '@/router.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { navbarItemDef } from '@/navbar.js';

const drawerMenuShowing = defineModel<boolean>('drawerMenuShowing');
const widgetsShowing = defineModel<boolean>('widgetsShowing');

const communityNavigation = computed(() => prefer.s.menu.includes('messages'));
const primaryItems = [
	{ key: 'menu', label: i18n.ts.menu, icon: 'ti ti-menu-2', action: () => { drawerMenuShowing.value = true; } },
	{ key: 'home', label: i18n.ts._community.home, icon: 'ti ti-home', action: () => mainRouter.push('/') },
	{ key: 'notifications', label: i18n.ts.notifications, icon: 'ti ti-bell', action: () => mainRouter.push('/my/notifications') },
	{ key: 'widgets', label: i18n.ts.widgets, icon: 'ti ti-apps', action: () => { widgetsShowing.value = true; } },
	{ key: 'publish', label: i18n.ts.note, icon: 'ti ti-pencil', action: () => { os.post(); } },
];

function isActive(key: string): boolean {
	const path = mainRouter.currentRoute.value.path;
	if (key === 'home') return path === '/' || path === '/timeline';
	if (key === 'notifications') return path.startsWith('/my/notifications');
	return false;
}

const primaryRoot = useTemplateRef('rootEl');
const legacyRoot = useTemplateRef('legacyRootEl');
const rootEl = computed(() => primaryRoot.value ?? legacyRoot.value);

const menuIndicated = computed(() => {
	for (const def in navbarItemDef) {
		if (def === 'notifications') continue;
		if (navbarItemDef[def].indicated) return true;
	}
	return false;
});

const rootElHeight = ref(0);

watch(rootEl, () => {
	if (rootEl.value) {
		rootElHeight.value = rootEl.value.offsetHeight;
		window.document.body.style.setProperty('--MI-minBottomSpacing', 'var(--MI-minBottomSpacingMobile)');
	} else {
		rootElHeight.value = 0;
		window.document.body.style.setProperty('--MI-minBottomSpacing', '0px');
	}
}, {
	immediate: true,
});
</script>

<style lang="scss" module>
.root {
	position: relative;
	z-index: 1;
	padding-bottom: env(safe-area-inset-bottom, 0px);
	display: grid;
	grid-template-columns: 1fr 1fr 1fr 1fr 1fr;
	width: 100%;
	box-sizing: border-box;
	background: var(--MI_THEME-navBg);
	color: var(--MI_THEME-navFg);
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.item {
	padding: 12px 0;

	&:first-child {
		padding-left: 12px;
	}

	&:last-child {
		padding-right: 12px;
	}

	&[aria-current='page'] .itemInner {
		color: var(--MI_THEME-accent);
		background: color-mix(in srgb, var(--MI_THEME-accent) 14%, transparent);
	}

	&.post {
		.itemInner {
			background: linear-gradient(90deg, var(--MI_THEME-buttonGradateA), var(--MI_THEME-buttonGradateB));
			color: var(--MI_THEME-fgOnAccent);

			&:hover {
				background: linear-gradient(90deg, hsl(from var(--MI_THEME-accent) h s calc(l + 5)), hsl(from var(--MI_THEME-accent) h s calc(l + 5)));
			}

			&:active {
				background: linear-gradient(90deg, hsl(from var(--MI_THEME-accent) h s calc(l + 5)), hsl(from var(--MI_THEME-accent) h s calc(l + 5)));
			}
		}
	}
}

.itemInner {
	position: relative;
	padding: 0;
	aspect-ratio: 1;
	width: 100%;
	max-width: 42px;
	margin: auto;
	align-content: center;
	border-radius: 100%;

	&:hover {
		background: var(--MI_THEME-panelHighlight);
	}

	&:active {
		background: var(--MI_THEME-panelHighlight);
	}
}

.itemIcon {
	font-size: 19px;
}

.itemIndicator {
	position: absolute;
	top: 3px;
	inset-inline-end: 2px;
	box-shadow: 0 0 0 2px var(--MI_THEME-navBg);
	border-radius: 999px;
	color: var(--MI_THEME-indicator);
	font-size: 10px;
	pointer-events: none;

	&:has(.itemIndicateValueIcon) {
		top: -2px;
		inset-inline-end: -4px;
		animation: none;
		font-size: 9px;
	}
}
</style>
