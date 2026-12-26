<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader v-if="!panelPage && !desktopProfile" class="settingsHeader" :title="inSection ? childInfo?.title ?? i18n.ts.settings : i18n.ts.settings" :parentPath="inSection ? '/settings' : undefined">
			<MkA v-if="inSection && currentPage?.route.name === 'profile' && $i" class="_button" :to="userPage($i)" :aria-label="i18n.ts._community.myPage">
				<i class="ti ti-user-circle" aria-hidden="true"></i>
			</MkA>
			<button v-else-if="narrow || !prefer.r.communityDesktopNavigation.value" class="_button" :aria-label="store.r.darkMode.value ? labels.lightMode : labels.darkMode" @click="toggleDarkMode">
				<i class="ti" :class="store.r.darkMode.value ? 'ti-sun' : 'ti-moon'" aria-hidden="true"></i>
			</button>
		</MkProfileHeader>
	</template>
	<div class="settingsFrame" :class="{ accountPanel: panelPage || desktopProfile, editing: inSection }">
		<div ref="el" class="vvcocwet" :class="{ wide: !narrow }">
			<div class="body">
				<nav v-show="!inSection" class="nav" :aria-label="i18n.ts.settings">
					<div class="_gaps_s">
						<MkInfo v-if="emailNotConfigured" warn class="info">{{ i18n.ts.emailNotConfiguredWarning }} <MkA to="/settings/email" class="_link configure">{{ i18n.ts.configure }}</MkA></MkInfo>
						<MkSuperMenu :def="menuDef" :settingsList="narrow ? 'mobile' : 'desktop'" :searchIndex="searchIndex"></MkSuperMenu>
					</div>
				</nav>
				<div v-if="!narrow || inSection" class="main">
					<MkProfileHeader v-if="desktopProfile" class="profileHeader" :title="i18n.ts.profile">
						<button v-if="!prefer.r.communityDesktopNavigation.value" class="_button" :aria-label="store.r.darkMode.value ? labels.lightMode : labels.darkMode" @click="toggleDarkMode">
							<i class="ti" :class="store.r.darkMode.value ? 'ti-sun' : 'ti-moon'" aria-hidden="true"></i>
						</button>
						<MkA v-else-if="$i" class="_button" :to="userPage($i)" :aria-label="i18n.ts._community.myPage">
							<i class="ti ti-user-circle" aria-hidden="true"></i>
						</MkA>
					</MkProfileHeader>
					<div style="container-type: inline-size;">
						<AccountPanel v-if="preferencePanel" :title="childInfo?.title ?? i18n.ts.settings" preferences :securityChild="currentPage?.route.path === '/apps'">
							<NestedRouterView/>
						</AccountPanel>
						<NestedRouterView v-else/>
					</div>
				</div>
			</div>
		</div>
	</div>
</PageWithHeader>
</template>

<script setup lang="ts">
import AccountPanel from './account-panel.vue';
import { computed, nextTick, onActivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import type { PageMetadata } from '@/page.js';
import type { SuperMenuDef } from '@/components/MkSuperMenu.vue';
import { i18n } from '@/i18n.js';
import { getScrollContainer } from '@@/js/scroll.js';
import { userPage } from '@@/js/user.js';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import { toggleDarkMode } from '@/utility/toggle-dark-mode.js';
import MkInfo from '@/components/MkInfo.vue';
import MkSuperMenu from '@/components/MkSuperMenu.vue';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { visibleSettings } from '@/utility/settings-visibility.js';
import { instance } from '@/instance.js';
import { definePage, provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import * as os from '@/os.js';
import { useRouter } from '@/router.js';
import { store } from '@/store.js';
import { signout } from '@/signout.js';
import { filterSearchIndexes, genSearchIndexes } from '@/utility/inapp-search.js';

const allSettings = await import('search-index:settings').then(({ searchIndexes }) => {
	let items = genSearchIndexes(searchIndexes);
	if (instance.federation === 'none') {
		const remoteTerms = new Set<string>([i18n.ts._followApproval.remote, i18n.ts._followApproval.remoteDescription]);
		items = filterSearchIndexes(items, item => !item.keywords.includes('federation'))
			.map(item => ({ ...item, keywords: item.keywords.filter(term => !remoteTerms.has(term)) }));
	}
	if (!$i?.isAdmin) return filterSearchIndexes(items, item => !item.keywords.includes('drive-upload-folder'));
	return items.map(item => item.path === '/settings/drive'
		? { ...item, label: i18n.ts.drive, icon: 'ti ti-cloud', texts: [i18n.ts._settings.driveBanner] }
		: item);
});

const searchIndex = computed(() => visibleSettings(allSettings, prefer.r.devMode.value, prefer.r.communityDesktopNavigation.value, instance.enableEmail, $i?.policies));

const indexInfo = {
	title: i18n.ts.settings,
	icon: 'ti ti-settings',
	hideHeader: true,
};
const INFO = ref<PageMetadata>(indexInfo);
const el = useTemplateRef('el');
const childInfo = ref<null | PageMetadata>(null);

const router = useRouter();

const narrow = ref(false);
const NARROW_THRESHOLD = 710;

const currentPage = computed(() => router.currentRef.value.child);

const desktopProfile = computed(() => !narrow.value && currentPage.value?.route.name === 'profile');

const menuSection = computed(() => {
	const route = currentPage.value?.route;
	if (route?.path === '/apps') return 'security';
	if (route?.path === '/custom-css') return 'other';
	return route?.name ?? '';
});

const preferencePanel = computed(() => ['notifications', 'sounds', 'theme', 'preferences', 'navbar', 'emoji-palette', 'avatarDecoration', 'other', 'drive', 'statusbar', 'plugin', 'account-data', 'connect', 'deck', 'profiles'].includes(currentPage.value?.route.name ?? ''));
const panelPage = computed(() => preferencePanel.value || ['mute-block', 'security', 'privacy', 'accounts', 'email'].includes(currentPage.value?.route.name ?? ''));

const ro = new ResizeObserver((entries, observer) => {
	if (entries.length === 0) return;
	const width = entries[0].borderBoxSize[0].inlineSize;
	if (width > 0) narrow.value = width < NARROW_THRESHOLD;
});

const labels = i18n.ts._communityLayout;
const prefs = i18n.ts._communityPreferences;

const menuDef = computed<SuperMenuDef[]>(() => [{
	title: labels.account,
	items: [{
		icon: 'ti ti-user',
		text: i18n.ts.profile,
		to: '/settings/profile',
		active: ['profile', 'avatarDecoration'].includes(currentPage.value?.route.name ?? ''),
	}, {
		icon: 'ti ti-shield-check',
		text: i18n.ts._communityAccount.security,
		to: '/settings/security',
		active: ['security', 'email'].includes(menuSection.value),
	}, {
		icon: 'ti ti-lock',
		text: i18n.ts._communityAccount.privacyTitle,
		to: '/settings/privacy',
		active: currentPage.value?.route.name === 'privacy',
	}, {
		icon: 'ti ti-ban',
		text: i18n.ts._communityProtection.title,
		to: '/settings/mute-block',
		active: currentPage.value?.route.name === 'mute-block',
	}],
}, {
	title: prefs.messages,
	items: [{
		icon: 'ti ti-bell',
		text: prefs.notify,
		to: '/settings/notifications',
		active: currentPage.value?.route.name === 'notifications',
	}, {
		icon: 'ti ti-volume',
		text: i18n.ts.sounds,
		to: '/settings/sounds',
		active: currentPage.value?.route.name === 'sounds',
	}, {
		icon: $i?.isAdmin ? 'ti ti-cloud' : 'ti ti-photo',
		text: $i?.isAdmin ? i18n.ts.drive : i18n.ts._mediaManager.media,
		to: '/settings/drive',
		active: currentPage.value?.route.name === 'drive',
	}],
}, {
	title: prefs.display,
	items: [{
		icon: 'ti ti-palette',
		text: prefs.appearance,
		to: '/settings/theme',
		active: currentPage.value?.route.name === 'theme',
	}, {
		icon: 'ti ti-typography',
		text: prefs.reading,
		to: '/settings/preferences',
		active: menuSection.value === 'preferences',
	}, {
		icon: 'ti ti-layout-sidebar',
		text: i18n.ts._simpleSettings.layout,
		to: '/settings/navbar',
		active: ['navbar', 'deck', 'statusbar'].includes(currentPage.value?.route.name ?? ''),
	}, {
		icon: 'ti ti-mood-happy',
		text: prefs.emoji,
		to: '/settings/emoji-palette',
		active: currentPage.value?.route.name === 'emoji-palette',
	}],
}, {
	title: i18n.ts._communityAccount.deviceGroup,
	items: [{
		icon: 'ti ti-users',
		text: i18n.ts._communityAccount.accounts,
		to: '/settings/accounts',
		active: currentPage.value?.route.name === 'accounts',
	}, {
		icon: 'ti ti-settings',
		text: prefs.advanced,
		to: '/settings/other',
		active: ['other', 'plugin', 'connect', 'account-data', 'profiles'].includes(menuSection.value),
	}, ...($i && (!instance.disableRegistration || $i.policies.canInvite) ? [{
		icon: 'ti ti-user-plus',
		text: i18n.ts._toolbox.inviteFriends,
		to: '/invite',
	}] : []), {
		icon: 'ti ti-help-circle',
		text: i18n.ts._communityGuide.help,
		to: '/contact',
	}, {
		type: 'button',
		icon: 'ti ti-power',
		text: i18n.ts.logout,
		action: async () => {
			const { canceled } = await os.confirm({
				type: 'warning',
				title: i18n.ts.logoutConfirm,
				text: i18n.ts.logoutWillClearClientData,
			});
			if (canceled) return;
			signout();
		},
		danger: true,
	}],
}]);

function syncLayout() {
	if (!el.value?.offsetWidth) return;
	narrow.value = el.value.offsetWidth < NARROW_THRESHOLD;
	if (!narrow.value && currentPage.value?.route.name == null) router.replace('/settings/profile');
}

onMounted(() => {
	if (el.value) ro.observe(el.value);
	syncLayout();
});

onActivated(syncLayout);

onUnmounted(() => {
	ro.disconnect();
});

watch([router.currentRef, narrow], ([to, isNarrow]) => {
	if (to.route.name === 'settings' && to.child?.route.name == null && !isNarrow) {
		router.replace('/settings/profile');
	}
});

const emailNotConfigured = computed(() => $i && instance.enableEmail && ($i.email == null || !$i.emailVerified));

provideMetadataReceiver((metadataGetter) => {
	const info = metadataGetter();
	if (info == null) {
		childInfo.value = null;
	} else {
		childInfo.value = info;
		INFO.value.needWideArea = info.needWideArea ?? undefined;
	}
});
provideReactiveMetadata(INFO);

const inSection = computed(() => narrow.value && currentPage.value?.route.name != null);

// Nested routes share a scroller. Enter at the top of the new form and
// return to the previous menu position without overriding search anchors.
let menuScroll = 0;
watch(() => currentPage.value?.route.path, async (path, previous) => {
	if (!path || router.currentRef.value.route.name !== 'settings' || !el.value?.isConnected) return;
	const scroller = getScrollContainer(el.value);
	if (!scroller) return;
	if (narrow.value && previous === '/') menuScroll = scroller.scrollTop;
	scroller.scrollTop = 0;
	if (narrow.value && path === '/') {
		await nextTick();
		if (currentPage.value?.route.path === '/') scroller.scrollTop = menuScroll;
	}
});

definePage(() => INFO.value);
// w 890
// h 700
</script>

<style lang="scss" scoped>
.settingsHeader { --home-width: 1012px; }
.profileHeader {
	position: sticky;
	top: 0;
	z-index: 2;
	border-radius: 0;
	border-bottom: 1px solid var(--MI_THEME-divider);
}
.configure { white-space: nowrap; }

.settingsFrame {
	width: min(1012px, 100%);
	margin: 16px auto;
	padding-bottom: env(safe-area-inset-bottom);

	&.editing, &.accountPanel { margin-top: 0; }
	&.accountPanel .vvcocwet.wide > .body > .nav { border-radius: 0 0 var(--MI-radius) var(--MI-radius); }
	&:not(.editing) .vvcocwet:not(.wide) { padding-inline: 10px; box-sizing: border-box; width: 100%; }
	@media (min-width: 710px) and (max-width: 960px) { width: calc(100% - 20px); }

	@media (max-width: 600px) { margin-top: 12px; }
}

@media (min-width: 1200px) {
	.settingsFrame {
		.vvcocwet.wide > .body { grid-template-columns: 242px minmax(0, 1fr); gap: 20px; }
		.vvcocwet.wide > .body > .nav { padding-inline: 14px; }
	}
}

.vvcocwet.wide > .body {
	display: grid;
	grid-template-columns: 230px minmax(0, 1fr);
	gap: 16px;
	align-items: start;

	> .nav {
		position: sticky;
		top: var(--MI-stickyTop, 0px);
		max-height: calc(100cqh - var(--MI-stickyTop, 0px) - 16px);
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		box-sizing: border-box;
		padding: 15px 12px;
		background: var(--MI_THEME-panel);
		border-radius: var(--MI-radius);
		box-shadow: var(--home-shadow);
	}
}
</style>
