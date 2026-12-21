<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<XQuickSearch v-if="searchOpen" mobile :tags="[]" @cancel="cancelSearch" @navigate="navigateSearch"/>
<div :inert="searchOpen" :style="chatBounds" :class="[$style.root, { [$style.home]: communityHome, [$style.chat]: mobileChat, '_forceShrinkSpacer': deviceKind === 'smartphone' }]">
	<XTitlebar v-if="prefer.r.showTitlebar.value" style="flex-shrink: 0;"/>

	<div :class="$style.nonTitlebarArea">
		<XSidebar v-if="!isMobile" :home="communityHome" :class="$style.sidebar" :showWidgetButton="!showWidgetsSide" @widgetButtonClick="widgetsShowing = true"/>

		<div :class="[$style.contents, !isMobile && prefer.r.showTitlebar.value ? $style.withSidebarAndTitlebar : null]" @contextmenu.stop="onContextmenu">
			<div>
				<XReloadSuggestion v-if="shouldSuggestReload"/>
				<XThemePreviewing v-if="isThemePreviewMode"/>
				<XAnnouncements v-if="$i"/>
				<XStatusBars :class="$style.statusbars"/>
			</div>
			<StackingRouterView v-if="prefer.s['experimental.stackingRouterView']" :class="$style.content"/>
			<RouterView v-else :class="$style.content"/>
			<XMobileFooterMenu v-if="isMobile && !mobileChat && !editingProfile && !((reading || libraryDetail) && communityHome)" ref="navFooter" v-model:drawerMenuShowing="drawerMenuShowing" v-model:widgetsShowing="widgetsShowing"/>
		</div>

		<div v-if="widgetsAllowed" :class="$style.widgets" :data-testid="wide ? 'desktop-widgets' : undefined">
			<div v-if="showWidgetsSide && communityHome && prefer.r.communitySidebar.value && mainRouter.currentRoute.value.path === '/search'" ref="searchRail" :class="$style.searchRail"></div>
			<XKupingSidebar v-if="wide && isKuping && prefer.r.communitySidebar.value"/>
			<XWidgets v-else-if="wide" :home="communityHome" :community="prefer.r.communitySidebar.value" :searching="mainRouter.currentRoute.value.path === '/search'" :hideRooms="isTopic" :discovering="isTopic || (mainRouter.currentRoute.value.path === '/explore' && !hotPage)"/>
		</div>
	</div>

	<XCommon v-model:drawerMenuShowing="drawerMenuShowing" v-model:widgetsShowing="widgetsShowing"/>
</div>
</template>

<script lang="ts" setup>
import { defineAsyncComponent, useTemplateRef, provide, shallowRef, onBeforeUnmount, computed, ref, watch } from 'vue';
import { instanceName } from '@@/js/config.js';
import { isLink } from '@@/js/is-link.js';
import XQuickSearch from './_common_/quick-search.vue';
import XCommon from './_common_/common.vue';
import type { entities } from 'misskey-js';
import type { PageMetadata } from '@/page.js';
import XMobileFooterMenu from '@/ui/_common_/mobile-footer-menu.vue';
import XReloadSuggestion from '@/ui/_common_/ReloadSuggestion.vue';
import XThemePreviewing from '@/ui/_common_/ThemePreviewing.vue';
import XTitlebar from '@/ui/_common_/titlebar.vue';
import XSidebar from '@/ui/_common_/navbar.vue';
import { isPreviewMode as isThemePreviewMode } from '@/theme.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import { deviceKind } from '@/utility/device-kind.js';
import { miLocalStorage } from '@/local-storage.js';
import { isChatDetail, viewportBounds } from '@/pages/chat/mobile-layout.js';
import { sidebarScoreKey } from '@/composables/work-score.js';
import { mainRouter } from '@/router.js';
import { prefer } from '@/preferences.js';
import { DI } from '@/di.js';
import { shouldSuggestReload } from '@/utility/reload-suggest.js';

const XKupingSidebar = defineAsyncComponent(() => import('@/pages/kuping-sidebar.vue'));
const XWidgets = defineAsyncComponent(() => import('./_common_/widgets.vue'));
const XStatusBars = defineAsyncComponent(() => import('@/ui/_common_/statusbars.vue'));
const XAnnouncements = defineAsyncComponent(() => import('@/ui/_common_/announcements.vue'));

const isRoot = computed(() => mainRouter.currentRoute.value.name === 'index');

function useMedia(query: string) {
	const media = window.matchMedia(query);
	const matches = ref(media.matches);
	const update = () => { matches.value = media.matches; };
	media.addEventListener('change', update);
	onBeforeUnmount(() => media.removeEventListener('change', update));
	return matches;
}

const narrow = useMedia('(max-width: 500px)');
const wide = useMedia('(min-width: 1100px)');
const tablet = useMedia('(max-width: 960px)');
const isKuping = computed(() => mainRouter.currentRoute.value.path === '/works' || mainRouter.currentRoute.value.path.startsWith('/works/'));
const hotPage = computed(() => {
	const tab = mainRouter.currentRef.value.props.get('initialTab');
	return !tab || tab === 'hot' || tab === 'week';
});
const isTopic = computed(() => mainRouter.currentRoute.value.path.startsWith('/tags/'));
const reading = computed(() => mainRouter.currentRoute.value.path.startsWith('/notes/'));
provide(sidebarScoreKey, shallowRef());
provide('readingNote', reading);
const pageMetadata = ref<null | PageMetadata>(null);
provide('readingContext', shallowRef(null));
provide('sidebarTopic', computed(() => isTopic.value ? String(mainRouter.currentRef.value.props.get('tag') ?? '') : ''));
const profileOwner = shallowRef<entities.User | null>(null);
provide('profileOwner', profileOwner);
provide('sidebarProfile', computed(() => mainRouter.currentRoute.value.path === '/@:acct/:page?' ? profileOwner.value : undefined));

const discoveryDetail = computed(() => {
	const route = mainRouter.currentRef.value;
	return (route.route.path === '/explore' && route.props.get('initialTab') === 'events')
		|| (route.route.path === '/announcements/:announcementId' && pageMetadata.value?.needWideArea);
});
const secondaryPaths = new Set([
	'/my/lists/:listId', '/my/antennas/create', '/my/antennas/:antennaId',
	'/chat/messages/:messageId', '/my/favorites', '/share', '/invite', '/ads', '/about', '/about-misskey', '/:(*)', '/announcements/:announcementId',
]);
const toolPaths = new Set([
	...secondaryPaths,
	'/my/lists', '/my/antennas',
	'/my/drive/file/:fileId', '/timeline/list/:listId', '/list/:listId', '/timeline/antenna/:antennaId', '/preview', '/debug',
	'/my/drive', '/my/drive/folder/:folder', '/my/achievements', '/games',
	'/gallery', '/gallery/new', '/gallery/:postId', '/gallery/:postId/edit',
	'/pages', '/pages/new', '/pages/edit/:initPageId', '/@:username/pages/:pageName(*)',
	'/play', '/play/new', '/play/:id', '/play/:id/edit', '/announcements', '/contact',
	'/roles/:roleId', '/user-tags/:tag', '/instance-info/:host', '/lookup', '/theme-editor', '/install-extensions',
	'/api-console', '/scratchpad', '/qr', '/registry', '/registry/keys/:domain/:path(*)?', '/registry/value/:domain/:path(*)?',
	'/admin', '/admin/user/:userId', '/admin/file/:fileId', '/custom-emojis-manager', '/avatar-decorations',
]);
const toolPage = computed(() => toolPaths.has(mainRouter.currentRoute.value.path));
const libraryDetail = computed(() => secondaryPaths.has(mainRouter.currentRoute.value.path) || discoveryDetail.value || ['/theme-editor', '/qr', '/lookup', '/api-console', '/scratchpad', '/registry', '/registry/keys/:domain/:path(*)?', '/registry/value/:domain/:path(*)?', '/debug', '/preview', '/play/new', '/play/:id/edit', '/install-extensions', '/contact', '/pages/new', '/pages/edit/:initPageId', '/gallery/new', '/gallery/:postId/edit', '/my/drive', '/my/drive/folder/:folder', '/my/drive/file/:fileId', '/@:acct/following', '/@:acct/followers', '/my/follow-requests', '/my/reports', '/my/clips', '/clips/:clipId', '/my/activity', '/my/drafts'].includes(mainRouter.currentRoute.value.path));
const usesFeedLayout = computed(() => isKuping.value || toolPage.value || libraryDetail.value || reading.value || isTopic.value || isChatDetail(mainRouter.currentRoute.value.path) || ['/', '/timeline', '/explore', '/search', '/chat', '/my/messages', '/my', '/settings', '/@:acct/:page?'].includes(mainRouter.currentRoute.value.path));
const isMobile = computed(() => deviceKind === 'smartphone' || narrow.value
	|| (usesFeedLayout.value && tablet.value && prefer.r.communityDesktopNavigation.value && prefer.r.communityMobileNavigation.value));
const communityHome = computed(() => usesFeedLayout.value
	&& (isMobile.value ? prefer.r.communityMobileNavigation.value : prefer.r.communityDesktopNavigation.value));
const editingProfile = computed(() => communityHome.value && mainRouter.currentRoute.value.path === '/settings' && ['profile', 'mute-block', 'security', 'privacy', 'accounts', 'email', 'notifications', 'sounds', 'theme', 'preferences', 'navbar', 'emoji-palette', 'avatarDecoration', 'other', 'drive', 'statusbar', 'plugin', 'account-data', 'connect', 'deck', 'profiles'].includes(mainRouter.currentRef.value.child?.route.name ?? ''));
const mobileChat = computed(() => isMobile.value && isChatDetail(mainRouter.currentRoute.value.path));
const chatBounds = ref<ReturnType<typeof viewportBounds>>();
watch(mobileChat, (active, _, onCleanup) => {
	const view = window.visualViewport;
	if (!active || !view) return;
	const update = () => { chatBounds.value = viewportBounds(view); };
	update();
	view.addEventListener('resize', update);
	view.addEventListener('scroll', update);
	onCleanup(() => {
		view.removeEventListener('resize', update);
		view.removeEventListener('scroll', update);
		chatBounds.value = undefined;
	});
}, { immediate: true });

const widgetsAllowed = computed(() => !libraryDetail.value && !toolPage.value && !isMobile.value && !pageMetadata.value?.needWideArea &&
	!/^\/(?:settings|chat|my$|my\/(?:messages|notifications|drafts)|admin)(?:\/|$)/u.test(mainRouter.currentRoute.value.path));
const showWidgetsSide = computed(() => widgetsAllowed.value && wide.value);
provide('communitySearchRail', useTemplateRef<HTMLDivElement>('searchRail'));
provide('topicRail', computed(() => showWidgetsSide.value && communityHome.value && isTopic.value && prefer.r.communitySidebar.value));
provide('kupingRail', computed(() => showWidgetsSide.value && isKuping.value && prefer.r.communitySidebar.value));
provide('communityHotPage', computed(() => mainRouter.currentRoute.value.path === '/explore' && hotPage.value));
provide('communitySidebarSearch', computed(() => showWidgetsSide.value && communityHome.value && prefer.r.communitySidebar.value && !isKuping.value && mainRouter.currentRoute.value.path !== '/search'));
const searchOpen = ref(false);
let searchTrigger: HTMLElement | null = null;

provide('openCommunitySearch', () => {
	if (searchOpen.value) return;
	searchTrigger = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
	window.history.pushState({ ...window.history.state, quickSearch: true, fromApp: true }, '');
	searchOpen.value = true;
});

function cancelSearch() {
	if (window.history.state?.quickSearch) window.history.back();
	else searchOpen.value = false;
}

function navigateSearch(path: string) {
	searchOpen.value = false;
	mainRouter.replaceByPath(path);
}

function restoreSearch() {
	if (!searchOpen.value) return;
	searchOpen.value = false;
	const trigger = searchTrigger;
	requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
}

window.addEventListener('popstate', restoreSearch);
onBeforeUnmount(() => window.removeEventListener('popstate', restoreSearch));
watch(isMobile, mobile => {
	if (!mobile && searchOpen.value) cancelSearch();
});

const widgetsShowing = ref(false);
watch(showWidgetsSide, visible => {
	if (visible) widgetsShowing.value = false;
});
provide('communityHome', communityHome);
provide('communityPanel', computed(() => communityHome.value && toolPage.value));
provide('openCommunityWidgets', () => { widgetsShowing.value = true; });

provide(DI.router, mainRouter);
provideMetadataReceiver((metadataGetter) => {
	const info = metadataGetter();
	pageMetadata.value = info;
	if (pageMetadata.value) {
		if (isRoot.value && pageMetadata.value.title === instanceName) {
			window.document.title = pageMetadata.value.title;
		} else {
			window.document.title = `${pageMetadata.value.title} | ${instanceName}`;
		}
	}
});
provideReactiveMetadata(pageMetadata);

const drawerMenuShowing = ref(false);
provide('communityMobileLayout', computed(() => isMobile.value && !mobileChat.value && !editingProfile.value && !libraryDetail.value && !reading.value && prefer.r.communityMobileNavigation.value));

function closeDrawers() {
	drawerMenuShowing.value = false;
	widgetsShowing.value = false;
}

mainRouter.on('change', closeDrawers);
onBeforeUnmount(() => mainRouter.off('change', closeDrawers));

if (window.innerWidth > 1024) {
	const tempUI = miLocalStorage.getItem('ui_temp');
	if (tempUI) {
		miLocalStorage.setItem('ui', tempUI);
		miLocalStorage.removeItem('ui_temp');
		window.location.reload();
	}
}

function onContextmenu(ev: PointerEvent) {
	if (isLink(ev.target as HTMLElement)) return;
	if (['INPUT', 'TEXTAREA', 'IMG', 'VIDEO', 'CANVAS'].includes((ev.target as HTMLElement).tagName) || (ev.target as HTMLElement).attributes.getNamedItem('contenteditable') != null) return;
	if (window.getSelection()?.toString() !== '') return;
	const path = mainRouter.getCurrentFullPath();
	os.contextMenu([{
		type: 'label',
		text: path,
	}, {
		icon: 'ti ti-window-maximize',
		text: i18n.ts.openInWindow,
		action: () => {
			os.pageWindow(path);
		},
	}], ev);
}
</script>

<style lang="scss" module>

.root {
	height: 100dvh;
	overflow: clip;
	contain: strict;
	display: flex;
	flex-direction: column;
	background: var(--MI_THEME-navBg);
}

.chat {
	position: fixed;
	inset: 0 0 auto;
}

.nonTitlebarArea {
	display: flex;
	width: 100%;
	max-width: 1640px;
	margin-inline: auto;
	flex: 1;
	min-height: 0;
}

.sidebar {
	border-right: solid 0.5px var(--MI_THEME-divider);
}

.contents {
	display: flex;
	flex-direction: column;
	flex: 1;
	height: 100%;
	min-width: 0;

	&.withSidebarAndTitlebar {
		background: var(--MI_THEME-navBg);
		border-radius: 12px 0 0 0;
		overflow: clip;
	}
}

.content {
	flex: 1;
	min-height: 0;
}

.statusbars {
	position: sticky;
	top: 0;
	left: 0;
}

.searchRail:not(:empty) { margin-bottom: 16px; }

.widgets {
	// Reserve the column in the same layout pass as the feed breakpoint.
	@media (width < 1100px) { display: none; }

	width: clamp(272px, 22vw, 312px);
	flex-shrink: 0;
	height: 100%;
	box-sizing: border-box;
	overflow: auto;
	padding: var(--MI-margin) var(--MI-margin) calc(var(--MI-margin) + env(safe-area-inset-bottom, 0px));
	border-left: solid 0.5px var(--MI_THEME-divider);
	background: var(--MI_THEME-bg);
}

.home {
	--home-muted: var(--MI_THEME-muted, var(--MI_THEME-fg));
	--home-ink: color-mix(in srgb, var(--MI_THEME-fg) 88%, var(--MI_THEME-panel));
	--home-shadow: 0 3px 15px color-mix(in srgb, var(--MI_THEME-fgOnWhite) 3%, transparent);
	--MI-radius: 14px;
	--home-width: 714px;
	-webkit-font-smoothing: antialiased;
	background: var(--MI_THEME-bg);

	.nonTitlebarArea {
		max-width: 1284px;
	}

	.sidebar {
		border: 0;
	}

	.sidebar + .contents {
		margin-inline: 26px 24px;

		@media (max-width: 1320px) {
			margin-inline: 18px;
		}
	}

	.widgets {
		width: 300px;
		border: 0;
		padding: 18px 0;

		@media (max-width: 1320px) {
			width: 272px;
			margin-right: 18px;
		}
	}

	@media (min-width: 1440px) {
		--home-chat-width: clamp(1020px, 30vw + 588px, 1200px);
		--home-width: clamp(714px, 20vw + 426px, 834px);
		--home-library-width: max(770px, var(--home-width));
		--home-aside: clamp(300px, 10vw + 156px, 360px);
		--home-gap: clamp(25px, 2vw - 3.8px, 34px);

		.nonTitlebarArea {
			max-width: calc(220px + var(--home-width) + var(--home-aside) + 2 * var(--home-gap));
		}

		.sidebar + .contents {
			margin-inline: var(--home-gap);
		}

		.widgets {
			width: var(--home-aside);
		}
	}

	@media (min-width: 1100px) and (max-width: 1320px) {
		--home-width: 758px;
	}

	@media (max-width: 1099px) {
		--home-width: 740px;
	}

	@media (min-width: 601px) and (max-width: 960px) {
		--home-width: min(740px, 100% - 20px);
	}

	@media (max-width: 600px) {
		--MI-radius: 13px;
	}
}
</style>
