<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.root, acrylic ? $style.acrylic : null]">
	<div :class="$style.body">
		<div>
			<span :class="$style.instance">
				<img :src="instance.iconUrl || '/vite/wowcool.png'" :alt="instance.name ?? i18n.ts.instance" :class="$style.instanceIcon" draggable="false"/>
			</span>
			<MkA v-click-anime v-tooltip="(prefer.r.communityDesktopNavigation.value || prefer.r.menu.value.includes('messages') ? i18n.ts._community.home : i18n.ts.timeline)" :class="[$style.item, { [$style.active]: section === 'home' }]" :aria-label="i18n.ts._community.home" :aria-current="section === 'home' ? 'page' : undefined" to="/">
				<i :class="$style.itemIcon" class="ti ti-home ti-fw"></i>
			</MkA>
			<template v-for="item in menu">
				<div v-if="item === '-'" :class="$style.divider"></div>
				<component :is="navbarItemDef[item].to ? 'MkA' : 'button'" v-else-if="navbarItemDef[item] && (navbarItemDef[item].show == null || unref(navbarItemDef[item].show))" v-click-anime v-tooltip="navbarItemDef[item].title" class="_button" :class="[$style.item, { [$style.active]: section === item }]" :activeClass="section === null ? $style.active : null" :aria-current="section === item ? 'page' : undefined" :aria-label="navbarItemDef[item].title" :to="navbarItemDef[item].to" v-on="navbarItemDef[item].action ? { click: navbarItemDef[item].action } : {}">
					<i :class="[$style.itemIcon, navbarItemDef[item].icon]" class="ti-fw"></i>
					<span v-if="navbarItemDef[item].indicated" :class="$style.indicator" class="_blinkingIndicator"><i class="_indicatorCircle"></i></span>
				</component>
			</template>
			<button v-if="!prefer.r.communityDesktopNavigation.value" v-click-anime v-tooltip="i18n.ts.more" type="button" :aria-label="i18n.ts.more" :class="$style.item" class="_button" data-testid="navigation-more" @click="more">
				<i :class="$style.itemIcon" class="ti ti-dots ti-fw" aria-hidden="true"></i>
				<span v-if="$i?.hasUnreadAnnouncement && !menu.includes('announcements')" :class="$style.indicator" aria-hidden="true"><i class="_indicatorCircle"></i></span>
			</button>
			<div v-if="$i && ($i.isAdmin || $i.isModerator)" :class="$style.divider"></div>
			<MkA v-if="$i && ($i.isAdmin || $i.isModerator)" v-click-anime v-tooltip="i18n.ts.controlPanel" :class="$style.item" :activeClass="$style.active" :aria-label="i18n.ts.controlPanel" to="/admin" :behavior="settingsWindowed ? 'window' : null">
				<i :class="$style.itemIcon" class="ti ti-dashboard ti-fw"></i>
			</MkA>
		</div>
		<div :class="$style.right">
			<MkA v-click-anime v-tooltip="i18n.ts.settings" :class="$style.item" :activeClass="$style.active" :aria-label="i18n.ts.settings" to="/settings" :behavior="settingsWindowed ? 'window' : null">
				<i :class="$style.itemIcon" class="ti ti-settings ti-fw"></i>
			</MkA>
			<button v-if="$i" v-click-anime :aria-label="i18n.ts.switchAccount" aria-haspopup="menu" :class="[$style.item, $style.account]" class="_button" @click="openAccountMenu">
				<MkAvatar :user="$i" :class="$style.avatar"/><MkAcct :class="$style.acct" :user="$i"/>
			</button>
			<div :class="$style.post" @click="os.post()">
				<MkButton :aria-label="i18n.ts._community.publish" :class="$style.postButton" gradate rounded>
					<i class="ti ti-pencil ti-fw"></i>
				</MkButton>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, unref } from 'vue';
import * as os from '@/os.js';
import { navbarItemDef } from '@/navbar.js';
import MkButton from '@/components/MkButton.vue';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { getAccountMenu } from '@/accounts.js';
import { $i } from '@/i.js';
import { getDesktopNavigationItems, navigationSection } from '@/utility/desktop-navigation.js';
import { getHTMLElementOrNull } from '@/utility/get-dom-node-or-null.js';
import { useRouter } from '@/router.js';

const router = useRouter();
const WINDOW_THRESHOLD = 1400;

const props = defineProps<{
	acrylic?: boolean;
}>();

const settingsWindowed = ref(window.innerWidth >= WINDOW_THRESHOLD);
const menu = computed(() => getDesktopNavigationItems(prefer.r.menu.value, prefer.r.communityDesktopNavigation.value, true));

const section = computed(() => {
	const route = router.currentRef.value;
	const tab = route.props.get('initialTab');
	return navigationSection(route.route.path, menu.value, !!$i && route.props.get('acct') === $i.username, tab === 'events', typeof tab === 'string' ? tab : undefined);
});

async function openAccountMenu(ev: PointerEvent) {
	const anchor = ev.currentTarget;
	const menuItems = await getAccountMenu({
		withExtraOperation: true,
	});

	os.popupMenu(menuItems, anchor);
}

async function more(ev: MouseEvent) {
	const target = getHTMLElementOrNull(ev.currentTarget ?? ev.target);
	if (!target) return;
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkLaunchPad.vue').then(x => x.default), {
		anchorElement: target,
		anchor: { x: 'center', y: 'bottom' },
	}, { closed: () => dispose() });
}

function updateWidth() {
	settingsWindowed.value = window.innerWidth >= WINDOW_THRESHOLD;
}

window.addEventListener('resize', updateWidth, { passive: true });
onUnmounted(() => window.removeEventListener('resize', updateWidth));
</script>

<style lang="scss" module>
.root {
	--height: 60px;

	position: sticky;
	top: 0;
	z-index: 1000;
	width: 100%;
	height: var(--height);
	contain: strict;
	background: var(--MI_THEME-navBg);

	&.acrylic {
		background: color(from var(--MI_THEME-bg) srgb r g b / 0.75);
		-webkit-backdrop-filter: var(--MI-blur, blur(15px));
		backdrop-filter: var(--MI-blur, blur(15px));
	}
}

.body {
	max-width: 1380px;
	margin: 0 auto;
	display: flex;
	overflow: auto;
	overflow-y: clip;
	white-space: nowrap;
}

.item {
	position: relative;
	font-size: 0.9em;
	display: inline-block;
	padding: 0 12px;
	line-height: var(--height);

	&:hover {
		text-decoration: none;
		color: light-dark(hsl(from var(--MI_THEME-navFg) h s calc(l - 17)), hsl(from var(--MI_THEME-navFg) h s calc(l + 17)));
	}

	&.active {
		color: var(--MI_THEME-navActive);
	}
}

.itemIcon {
	margin-right: 0;
	left: 10px;
}

.avatar {
	margin-right: 0;
	width: 32px;
	height: 32px;
	vertical-align: middle;
}

.acct {
	margin-left: 8px;

	@media (max-width: 1200px) {
		display: none;
	}
}

.indicator {
	position: absolute;
	top: 0;
	left: 0;
	color: var(--MI_THEME-navIndicator);
	font-size: 8px;
}

.divider {
	display: inline-block;
	height: 16px;
	margin: 0 10px;
	border-right: solid 0.5px var(--MI_THEME-divider);
}

.instance {
	display: inline-block;
	position: relative;
	width: 56px;
	height: 100%;
	vertical-align: bottom;
	position: sticky;
	top: 0;
	left: 0;
	z-index: 1;
}

.instanceIcon {
	display: inline-block;
	width: 24px;
	position: absolute;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	margin: auto;
}

.right {
	display: flex;
	align-items: center;
	margin-left: auto;
	position: sticky;
	top: 0;
	right: 0;
	z-index: 1;
	contain: content;
	background: var(--MI_THEME-navBg);
}
.acrylic .right {
	background: transparent;
}

.post {
	display: inline-block;
	margin-right: 8px;
}

.postButton {
	width: 40px;
	height: 40px;
	padding: 0;
	min-width: 0;
}

.account {
	display: inline-flex;
	align-items: center;
	vertical-align: top;
	margin-right: 8px;
}
</style>
