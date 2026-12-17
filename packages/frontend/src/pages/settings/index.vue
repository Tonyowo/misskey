<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader v-if="!panelPage" class="settingsHeader" :title="inSection ? childInfo?.title ?? i18n.ts.settings : i18n.ts.settings" :parentPath="inSection ? '/settings' : undefined">
			<button v-if="inSection && currentPage?.route.name === 'profile'" class="_button" :aria-label="i18n.ts.more" @click="profileMenu">
				<i class="ti ti-dots" aria-hidden="true"></i>
			</button>
			<button v-else class="_button" :aria-label="store.r.darkMode.value ? labels.lightMode : labels.darkMode" @click="toggleDarkMode">
				<i class="ti" :class="store.r.darkMode.value ? 'ti-sun' : 'ti-moon'" aria-hidden="true"></i>
			</button>
		</MkProfileHeader>
	</template>
	<div class="settingsFrame" :class="{ accountPanel: panelPage, editing: inSection && (panelPage || currentPage?.route.name === 'profile') }">
		<div ref="el" class="vvcocwet" :class="{ wide: !narrow }">
			<div class="body">
				<div v-if="!narrow || currentPage?.route.name == null" class="nav">
					<div class="_gaps_s">
						<MkInfo v-if="emailNotConfigured" warn class="info">{{ i18n.ts.emailNotConfiguredWarning }} <MkA to="/settings/email" class="_link configure">{{ i18n.ts.configure }}</MkA></MkInfo>
						<MkSuperMenu :def="menuDef" :settingsList="narrow ? 'mobile' : 'desktop'" :searchIndex="searchIndex"></MkSuperMenu>
						<details v-if="showStorage || showBackup" class="backup _panel">
							<summary>{{ labels.backup }}</summary>
							<MkInfo v-if="showStorage" class="info">
								<div>{{ labels.persist }}</div>
								<div><button class="_textButton" @click="enableStoragePersistence">{{ i18n.ts.enable }}</button> | <button class="_textButton" @click="skipStoragePersistence">{{ i18n.ts.skip }}</button></div>
							</MkInfo>
							<MkInfo v-if="showBackup" class="info">
								<div>{{ i18n.ts._preferencesBackup.autoPreferencesBackupIsNotEnabledForThisDevice }}</div>
								<div><button class="_textButton" @click="enableAutoBackup">{{ i18n.ts.enable }}</button> | <button class="_textButton" @click="skipAutoBackup">{{ i18n.ts.skip }}</button></div>
							</MkInfo>
						</details>
					</div>
				</div>
				<div v-if="!(narrow && currentPage?.route.name == null)" class="main">
					<div style="container-type: inline-size;">
						<AccountPanel v-if="preferencePanel" :title="childInfo?.title ?? i18n.ts.settings" preferences>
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
import { computed, onActivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import type { PageMetadata } from '@/page.js';
import type { SuperMenuDef } from '@/components/MkSuperMenu.vue';
import { i18n } from '@/i18n.js';
import { userPage } from '@@/js/user.js';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import { toggleDarkMode } from '@/utility/toggle-dark-mode.js';
import MkInfo from '@/components/MkInfo.vue';
import MkSuperMenu from '@/components/MkSuperMenu.vue';
import { $i } from '@/i.js';
import { clearCache } from '@/utility/clear-cache.js';
import { instance } from '@/instance.js';
import { definePage, provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import * as os from '@/os.js';
import { useRouter } from '@/router.js';
import { enableAutoBackup, getPreferencesProfileMenu } from '@/preferences/utility.js';
import { store } from '@/store.js';
import { signout } from '@/signout.js';
import { filterSearchIndexes, genSearchIndexes } from '@/utility/inapp-search.js';
import { enableStoragePersistence, getStoragePersistenceStatusRef, storagePersistenceSupported, skipStoragePersistence } from '@/utility/storage.js';

const searchIndex = await import('search-index:settings').then(({ searchIndexes }) => {
	const items = genSearchIndexes(searchIndexes);
	if (!$i?.isAdmin) return filterSearchIndexes(items, item => !item.keywords.includes('drive-upload-folder'));
	return items.map(item => item.path === '/settings/drive'
		? { ...item, label: i18n.ts.drive, icon: 'ti ti-cloud', texts: [i18n.ts._settings.driveBanner] }
		: item);
});

const storagePersisted = await getStoragePersistenceStatusRef();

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

const preferencePanel = computed(() => ['notifications', 'sounds', 'theme', 'preferences', 'navbar', 'emoji-palette', 'avatarDecoration', 'other', 'drive', 'statusbar', 'plugin', 'account-data', 'connect', 'deck', 'profiles'].includes(currentPage.value?.route.name ?? ''));
const panelPage = computed(() => preferencePanel.value || ['mute-block', 'security', 'privacy', 'accounts', 'email'].includes(currentPage.value?.route.name ?? ''));

const ro = new ResizeObserver((entries, observer) => {
	if (entries.length === 0) return;
	const width = entries[0].borderBoxSize[0].inlineSize;
	if (width > 0) narrow.value = width < NARROW_THRESHOLD;
});

function skipAutoBackup() {
	store.set('showPreferencesAutoCloudBackupSuggestion', false);
}

const labels = i18n.ts._communityLayout;
const prefs = i18n.ts._communityPreferences;
const showStorage = computed(() => storagePersistenceSupported && !storagePersisted.value && store.r.showStoragePersistenceSuggestion.value);
const showBackup = computed(() => !store.r.enablePreferencesAutoCloudBackup.value && store.r.showPreferencesAutoCloudBackupSuggestion.value);

// Resolve generated marker IDs at build/runtime instead of persisting them across versions.
function shortcut(path: string, label: string) {
	const target = searchIndex.find(item => item.label === label && (item.path == null || item.path === path));
	return target ? path + '#' + target.id : path;
}

const menuDef = computed<SuperMenuDef[]>(() => [{
	title: labels.account,
	items: [{
		icon: 'ti ti-user',
		text: i18n.ts.profile,
		to: '/settings/profile',
		active: currentPage.value?.route.name === 'profile',
	}, {
		icon: 'ti ti-users',
		text: i18n.ts._communityAccount.accounts,
		to: '/settings/accounts',
		active: currentPage.value?.route.name === 'accounts',
	}, {
		icon: 'ti ti-shield-check',
		text: i18n.ts._communityAccount.security,
		to: '/settings/security',
		active: currentPage.value?.route.name === 'security',
	}, {
		icon: 'ti ti-lock',
		text: i18n.ts.privacy,
		to: '/settings/privacy',
		active: currentPage.value?.route.name === 'privacy',
	}, {
		icon: 'ti ti-mail',
		text: i18n.ts.email,
		to: '/settings/email',
		active: currentPage.value?.route.name === 'email',
	}],
}, {
	title: prefs.messages,
	items: [{
		icon: 'ti ti-bell',
		text: prefs.notify,
		to: '/settings/notifications',
		active: currentPage.value?.route.name === 'notifications',
	}, ...($i?.policies.chatAvailability === 'unavailable' ? [] : [{
		icon: 'ti ti-messages',
		text: i18n.ts._chat.chatAllowedUsers,
		to: shortcut('/settings/privacy', i18n.ts._communityAccount.chat),
	}]), {
		icon: 'ti ti-volume',
		text: i18n.ts.sounds,
		to: '/settings/sounds',
		active: currentPage.value?.route.name === 'sounds',
	}, {
		icon: 'ti ti-ban',
		text: labels.mute,
		to: '/settings/mute-block',
		active: currentPage.value?.route.name === 'mute-block',
	}, {
		icon: 'ti ti-cloud',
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
		active: currentPage.value?.route.name === 'preferences',
	}, {
		icon: 'ti ti-layout-sidebar',
		text: i18n.ts.navbar,
		to: '/settings/navbar',
		active: currentPage.value?.route.name === 'navbar',
	}, {
		icon: 'ti ti-mood-happy',
		text: prefs.emoji,
		to: '/settings/emoji-palette',
		active: currentPage.value?.route.name === 'emoji-palette',
	}, {
		icon: 'ti ti-sparkles',
		text: prefs.decorate,
		to: '/settings/avatar-decoration',
		active: currentPage.value?.route.name === 'avatarDecoration',
	}],
}, {
	title: labels.advanced,
	items: [{
		icon: 'ti ti-plug',
		text: i18n.ts.plugins,
		to: '/settings/plugin',
		active: currentPage.value?.route.name === 'plugin',
	}, {
		icon: 'ti ti-link',
		text: i18n.ts._settings.serviceConnection,
		to: '/settings/connect',
		active: currentPage.value?.route.name === 'connect',
	}, {
		icon: 'ti ti-package',
		text: i18n.ts._settings.accountData,
		to: '/settings/account-data',
		active: currentPage.value?.route.name === 'account-data',
	}, {
		icon: 'ti ti-dots',
		text: prefs.advanced,
		to: '/settings/other',
		active: currentPage.value?.route.name === 'other',
	}, {
		type: 'button',
		icon: 'ti ti-settings-2',
		text: labels.profiles,
		action: async (ev) => {
			os.popupMenu(getPreferencesProfileMenu(), ev.currentTarget ?? ev.target);
		},
	}, {
		type: 'button',
		icon: 'ti ti-trash',
		text: i18n.ts.clearCache,
		action: async () => {
			await clearCache();
		},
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

onMounted(() => {
	if (el.value == null) return; // TSを黙らすため

	ro.observe(el.value);

	narrow.value = el.value.offsetWidth < NARROW_THRESHOLD;

	if (!narrow.value && currentPage.value?.route.name == null) {
		router.replace('/settings/profile');
	}
});

onActivated(() => {
	if (el.value == null) return; // TSを黙らすため

	narrow.value = el.value.offsetWidth < NARROW_THRESHOLD;

	if (!narrow.value && currentPage.value?.route.name == null) {
		router.replace('/settings/profile');
	}
});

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

function profileMenu(ev: PointerEvent) {
	if (!$i) return;
	os.popupMenu([{
		type: 'link', icon: 'ti ti-user', text: i18n.ts._community.myPage, to: userPage($i),
	}, {
		type: 'link', icon: 'ti ti-sparkles', text: i18n.ts.decorate, to: '/settings/avatar-decoration',
	}], ev.currentTarget ?? ev.target);
}

definePage(() => INFO.value);
// w 890
// h 700
</script>

<style lang="scss" scoped>
.backup {
	padding: 0 12px;
	margin-top: 16px;

	summary {
		cursor: pointer;
		padding: 14px 0;
	}

	button {
		min-height: 44px;
		padding-inline: 8px;
	}
}

.settingsHeader { --home-width: 1012px; }
.configure { white-space: nowrap; }

.settingsFrame {
	width: min(1012px, 100%);
	margin: 16px auto;
	padding-bottom: env(safe-area-inset-bottom);

	&.editing { margin-top: 0; }
	&:not(.editing) .vvcocwet:not(.wide) { padding-inline: 10px; box-sizing: border-box; width: 100%; }
	@media (min-width: 710px) and (max-width: 960px) { width: calc(100% - 20px); }

	@media (max-width: 600px) { margin-top: 12px; }
}

@media (min-width: 1200px) {
	.settingsFrame.accountPanel {
		margin-top: 24px;
		.vvcocwet.wide > .body { grid-template-columns: 242px minmax(0, 1fr); gap: 20px; }
		.vvcocwet.wide > .body > .nav { padding-inline: 14px; }
	}
}

.vvcocwet.wide > .body {
	display: grid;
	grid-template-columns: 31% minmax(0, 1fr);
	gap: 22px;
	align-items: start;

	> .nav {
		padding: 15px 20px;
		background: var(--MI_THEME-panel);
		border-radius: var(--MI-radius);
		box-shadow: var(--home-shadow);
	}
}
</style>
