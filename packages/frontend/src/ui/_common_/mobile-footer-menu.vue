<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<nav v-if="communityNavigation" v-show="!concealed" ref="rootEl" :class="[$style.root, $style.community]" :aria-label="i18n.ts.navbar">
	<button v-for="item in primaryItems" :key="item.key" type="button" class="_button" :class="[$style.item, { [$style.post]: item.key === 'publish' }]" :aria-label="item.label" :aria-current="section === item.key ? 'page' : undefined" @click="item.action">
		<span :class="$style.itemInner">
			<i aria-hidden="true" :class="[$style.itemIcon, item.icon]"></i>
			<i v-if="item.key === 'messages' && ($i?.hasUnreadChatMessages || $i?.hasUnreadNotification || $i?.hasUnreadAnnouncement)" aria-hidden="true" :class="$style.itemIndicator" class="_indicatorCircle"></i>
		</span>
		<span class="_nowrap" :class="$style.label">{{ item.label }}</span>
	</button>
</nav>
<div v-else v-show="!concealed" ref="legacyRootEl" :class="$style.root">
	<button :class="$style.item" class="_button" :aria-label="i18n.ts.menu" @click="drawerMenuShowing = true">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-menu-2"></i><span v-if="menuIndicated" :class="$style.itemIndicator" class="_blinkingIndicator"><i class="_indicatorCircle"></i></span>
		</div>
	</button>

	<button :class="$style.item" class="_button" :aria-label="i18n.ts._community.home" @click="mainRouter.push('/')">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-home"></i>
		</div>
	</button>

	<button :class="$style.item" class="_button" :aria-label="i18n.ts.notifications" @click="mainRouter.push('/my/notifications')">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-bell"></i>
			<span v-if="$i?.hasUnreadNotification" :class="$style.itemIndicator" class="_blinkingIndicator">
				<span class="_indicateCounter" :class="$style.itemIndicateValueIcon">{{ $i.unreadNotificationsCount > 99 ? '99+' : $i.unreadNotificationsCount }}</span>
			</span>
		</div>
	</button>

	<button :class="$style.item" class="_button" :aria-label="i18n.ts.widgets" @click="widgetsShowing = true">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-apps"></i>
		</div>
	</button>

	<button :class="[$style.item, $style.post]" class="_button" :aria-label="i18n.ts._community.publish" @click="publish">
		<div :class="$style.itemInner">
			<i :class="$style.itemIcon" class="ti ti-pencil"></i>
		</div>
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed, useTemplateRef, watch } from 'vue';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { mainRouter } from '@/router.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { navigationSection } from '@/utility/desktop-navigation.js';
import { navbarItemDef } from '@/navbar.js';

const drawerMenuShowing = defineModel<boolean>('drawerMenuShowing');
const widgetsShowing = defineModel<boolean>('widgetsShowing');

const props = defineProps<{ legacy?: boolean; concealed?: boolean }>();
const communityNavigation = computed(() => !props.legacy && prefer.r.communityMobileNavigation.value);

function publish() {
	os.post();
}

function goHome() {
	// Re-tapping the active plaza should scroll up even after switching tabs.
	if (mainRouter.getCurrentFullPath() === '/#local') mainRouter.push('/', { hash: 'local' });
	else mainRouter.push('/');
}

const primaryItems = [
	{ key: 'home', label: i18n.ts._community.home, icon: 'ti ti-home', action: goHome },
	{ key: 'discover', label: i18n.ts._community.discover, icon: 'ti ti-compass', action: () => mainRouter.push('/explore') },
	{ key: 'publish', label: i18n.ts._community.publish, icon: 'ti ti-plus', action: publish },
	{ key: 'messages', label: i18n.ts._community.messages, icon: 'ti ti-messages', action: () => mainRouter.push('/my/messages') },
	{ key: 'profile', label: i18n.ts._community.myProfile, icon: 'ti ti-user', action: () => mainRouter.push('/my') },
];

const section = computed(() => {
	const route = mainRouter.currentRef.value;
	const path = mainRouter.currentRoute.value.path;
	if (path.startsWith('/announcements') || (path === '/explore' && route.props.get('initialTab') === 'groups')) return 'messages';
	const key = navigationSection(path, ['messages'], !!$i && route.props.get('acct') === $i.username, false);
	if (key === 'explore' || key === 'kuping' || key === 'search' || /^\/(?:pages|gallery|play|about)(?:\/|$)/u.test(path)) return 'discover';
	if (/^\/(?:settings|contact|invite|games|admin)(?:\/|$)/u.test(path)) return 'profile';
	return key;
});

const primaryRoot = useTemplateRef('rootEl');
const legacyRoot = useTemplateRef('legacyRootEl');
const rootEl = computed(() => props.concealed ? null : primaryRoot.value ?? legacyRoot.value);

const menuIndicated = computed(() => {
	for (const def in navbarItemDef) {
		if (def === 'notifications') continue;
		if (navbarItemDef[def].indicated) return true;
	}
	return false;
});

watch(rootEl, (el, _, onCleanup) => {
	if (!el) return;
	const style = window.document.body.style;
	const previous = style.getPropertyValue('--MI-minBottomSpacing');
	style.setProperty('--MI-minBottomSpacing', 'var(--MI-minBottomSpacingMobile)');
	onCleanup(() => style.setProperty('--MI-minBottomSpacing', previous));
}, { immediate: true });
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

.community {
	grid-template-columns: repeat(5, minmax(0, 1fr));
	padding-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px);
	flex: none;
	color: var(--home-ink, var(--MI_THEME-navFg));

	.item {
		display: grid;
		justify-items: center;
		padding: 6px 2px 5px;
		gap: 1px;
		grid-template-rows: 35px 18px;

		&.post .itemInner {
			width: 36px;
			height: 36px;
			margin-top: -2px;
			border-radius: 50%;
			background: var(--MI_THEME-primaryButton, var(--MI_THEME-accent));
			color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));

			.itemIcon {
				font-size: 23px;
			}
		}

		&[aria-current='page'] .itemInner {
			background: var(--MI_THEME-accentedBg);
		}

		&[aria-current='page'] {
			color: var(--MI_THEME-accent);
			font-weight: bold;
		}
	}

	.itemInner {
		display: grid;
		place-items: center;
		width: 40px;
		height: 32px;
		border-radius: 999px;
	}

	.itemIndicator {
		color: var(--MI_THEME-indicator);
	}

	.itemIcon {
		font-size: 19px;
	}

	.label {
		max-width: 100%;
		font-size: 12px;
		line-height: 16px;
	}
}
</style>
