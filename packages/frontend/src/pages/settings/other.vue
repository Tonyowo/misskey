<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker v-slot="{ isParentOfTarget }" path="/settings/other" :label="i18n.ts._communityPreferences.advanced" :keywords="['other']" icon="ti ti-dots">
	<MkA v-for="item in links" :key="item.to" :class="ui.row" :to="item.to">
		<i class="ti" :class="item.icon" aria-hidden="true"></i><span>{{ item.title }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
	</MkA>
	<button class="_button" :class="ui.row" @click="profileMenu">
		<i class="ti ti-settings-2" aria-hidden="true"></i><span>{{ i18n.ts._communityLayout.profiles }}</span><i class="ti ti-chevron-down" aria-hidden="true"></i>
	</button>
	<details :class="ui.details">
		<summary>{{ i18n.ts._simpleSettings.extensions }}</summary>
		<MkA v-for="item in toolLinks" :key="item.to" :class="ui.row" :to="item.to">
			<i class="ti" :class="item.icon" aria-hidden="true"></i><span>{{ item.title }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</details>
	<details :class="ui.details" :open="isParentOfTarget">
		<summary>{{ i18n.ts._simpleSettings.account }}</summary>
		<div class="_gaps_m">
			<div class="_gaps_s">
				<SearchMarker v-slot="accountSlot" :keywords="['account', 'info']">
					<MkFolder :defaultOpen="accountSlot.isParentOfTarget">
						<template #icon><SearchIcon><i class="ti ti-info-circle"></i></SearchIcon></template>
						<template #label><SearchLabel>{{ i18n.ts.accountInfo }}</SearchLabel></template>

						<div class="_gaps_m">
							<MkKeyValue>
								<template #key>ID</template>
								<template #value><span class="_monospace">{{ $i.id }}</span></template>
							</MkKeyValue>

							<MkKeyValue>
								<template #key>{{ i18n.ts.registeredDate }}</template>
								<template #value><MkTime :time="$i.createdAt" mode="detail"/></template>
							</MkKeyValue>

							<SearchMarker v-if="devMode" v-slot="slotProps" :keywords="['role', 'policy', 'technical-only']">
								<MkFolder :defaultOpen="slotProps.isParentOfTarget">
									<template #icon><i class="ti ti-badges"></i></template>
									<template #label><SearchLabel>{{ i18n.ts._role.policies }}</SearchLabel></template>

									<div class="_gaps_s">
										<div v-for="policy in Object.keys($i.policies)" :key="policy">
											{{ policy }} ... {{ $i.policies[policy as keyof typeof $i.policies] }}
										</div>
									</div>
								</MkFolder>
							</SearchMarker>
						</div>
					</MkFolder>
				</SearchMarker>

				<SearchMarker v-if="devMode" v-slot="slotProps" :keywords="['roles', 'technical-only']">
					<MkFolder :defaultOpen="slotProps.isParentOfTarget">
						<template #icon><SearchIcon><i class="ti ti-badges"></i></SearchIcon></template>
						<template #label><SearchLabel>{{ i18n.ts.rolesAssignedToMe }}</SearchLabel></template>

						<div class="_gaps_s">
							<MkRolePreview v-for="role in $i.roles" :key="role.id" :role="role" :forModeration="false"/>
						</div>
					</MkFolder>
				</SearchMarker>

				<SearchMarker v-if="instance.federation !== 'none'" v-slot="slotProps" :keywords="['account', 'move', 'migration', 'federation']">
					<MkFolder :defaultOpen="slotProps.isParentOfTarget">
						<template #icon><SearchIcon><i class="ti ti-plane"></i></SearchIcon></template>
						<template #label><SearchLabel>{{ i18n.ts.accountMigration }}</SearchLabel></template>

						<XMigration/>
					</MkFolder>
				</SearchMarker>

				<SearchMarker v-slot="slotProps" :keywords="['account', 'close', 'delete']">
					<MkFolder :defaultOpen="slotProps.isParentOfTarget">
						<template #icon><SearchIcon><i class="ti ti-alert-triangle"></i></SearchIcon></template>
						<template #label><SearchLabel>{{ i18n.ts.closeAccount }}</SearchLabel></template>

						<div class="_gaps_m">
							<FormInfo warn>{{ i18n.ts._accountDelete.mayTakeTime }}</FormInfo>
							<FormInfo>{{ i18n.ts._accountDelete.sendEmail }}</FormInfo>
							<MkButton v-if="!$i.isDeleted" danger @click="deleteAccount"><SearchText>{{ i18n.ts._accountDelete.requestAccountDelete }}</SearchText></MkButton>
							<MkButton v-else disabled>{{ i18n.ts._accountDelete.inProgress }}</MkButton>
						</div>
					</MkFolder>
				</SearchMarker>

			</div>
		</div>
	</details>
	<details :class="ui.details" :open="isParentOfTarget">
		<summary>{{ i18n.ts._simpleSettings.maintenance }}</summary>
		<div class="_gaps_m">
			<button class="_button" :class="ui.row" @click="confirmClearCache">
				<i class="ti ti-trash" aria-hidden="true"></i><span>{{ i18n.ts.clearCache }}</span>
			</button>
			<div class="_gaps_s">
				<SearchMarker v-if="devMode" v-slot="slotProps" :keywords="['experimental', 'feature', 'flags', 'technical-only']">
					<MkFolder :defaultOpen="slotProps.isParentOfTarget">
						<template #icon><SearchIcon><i class="ti ti-flask"></i></SearchIcon></template>
						<template #label><SearchLabel>{{ i18n.ts.experimentalFeatures }}</SearchLabel></template>

						<div class="_gaps_m">
							<MkSwitch v-model="skipNoteRender">
								<template #label>{{ i18n.ts._simpleSettings.render }}</template>
							</MkSwitch>
							<MkSwitch v-model="stackingRouterView">
								<template #label>{{ i18n.ts._simpleSettings.stack }}</template>
							</MkSwitch>
							<MkSwitch v-model="enableFolderPageView">
								<template #label>{{ i18n.ts._simpleSettings.folder }}</template>
							</MkSwitch>
							<MkSwitch v-model="enableHapticFeedback">
								<template #label>{{ i18n.ts._simpleSettings.haptic }}</template>
							</MkSwitch>
							<MkSwitch v-model="enableWebTranslatorApi">
								<template #label>{{ i18n.ts._simpleSettings.translator }}</template>
							</MkSwitch>
						</div>
					</MkFolder>
				</SearchMarker>

				<SearchMarker v-slot="slotProps" :keywords="['developer', 'mode', 'debug']">
					<MkFolder :defaultOpen="slotProps.isParentOfTarget">
						<template #icon><SearchIcon><i class="ti ti-code"></i></SearchIcon></template>
						<template #label><SearchLabel>{{ i18n.ts.developer }}</SearchLabel></template>

						<div class="_gaps_m">
							<MkSwitch v-model="devMode">
								<template #label>{{ i18n.ts.devMode }}</template>
							</MkSwitch>
						</div>
					</MkFolder>
				</SearchMarker>
			</div>

			<FormLink v-if="devMode" to="/registry"><template #icon><i class="ti ti-adjustments"></i></template>{{ i18n.ts.registry }}</FormLink>

			<hr>

			<MkButton @click="resetAllTips"><i class="ti ti-bulb"></i> {{ i18n.ts.redisplayAllTips }}</MkButton>
			<MkButton @click="hideAllTips"><i class="ti ti-bulb-off"></i> {{ i18n.ts.hideAllTips }}</MkButton>

			<hr>

			<template v-if="$i.policies.chatAvailability !== 'unavailable'">
				<MkButton @click="readAllChatMessages">{{ i18n.ts.readAllChatMessages }}</MkButton>

				<hr>
			</template>

			<MkButton v-if="storagePersistenceSupported && !storagePersisted" @click="enableStoragePersistence">{{ i18n.ts._settings.settingsPersistence_title }}</MkButton>
		</div>
	</details>
</SearchMarker>
</template>

<script lang="ts" setup>
import ui from './account.module.scss';
import { computed, watch } from 'vue';
import XMigration from './migration.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import FormLink from '@/components/form/link.vue';
import MkFolder from '@/components/MkFolder.vue';
import FormInfo from '@/components/MkInfo.vue';
import MkKeyValue from '@/components/MkKeyValue.vue';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { enableStoragePersistence, getStoragePersistenceStatusRef, storagePersistenceSupported } from '@/utility/storage.js';
import { ensureSignin } from '@/i.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import MkRolePreview from '@/components/MkRolePreview.vue';
import { signout } from '@/signout.js';
import { hideAllTips as _hideAllTips, resetAllTips as _resetAllTips } from '@/tips.js';
import { suggestReload } from '@/utility/reload-suggest.js';
import { getPreferencesProfileMenu } from '@/preferences/utility.js';
import { clearCache } from '@/utility/clear-cache.js';
import { updateCurrentAccount } from '@/accounts.js';
import { emitChatHomeInvalidated } from '@/pages/chat/state.js';

const labels = i18n.ts._communityPreferences;

const $i = ensureSignin();

const storagePersisted = await getStoragePersistenceStatusRef();

const skipNoteRender = prefer.model('skipNoteRender');
const devMode = prefer.model('devMode');
const stackingRouterView = prefer.model('experimental.stackingRouterView');
const enableFolderPageView = prefer.model('experimental.enableFolderPageView');
const enableHapticFeedback = prefer.model('experimental.enableHapticFeedback');
const enableWebTranslatorApi = prefer.model('experimental.enableWebTranslatorApi');

watch(skipNoteRender, () => {
	suggestReload();
});

async function confirmClearCache() {
	const { canceled } = await os.confirm({ type: 'question', title: i18n.ts.clearCache, text: i18n.ts.reloadConfirm });
	if (!canceled) await clearCache();
}

async function deleteAccount() {
	{
		const { canceled } = await os.confirm({
			type: 'warning',
			danger: true,
			okText: i18n.ts.continue,
			text: i18n.ts.deleteAccountConfirm,
		});
		if (canceled) return;
	}

	const auth = await os.authenticateDialog();
	if (auth.canceled) return;

	await os.apiWithDialog('i/delete-account', {
		password: auth.result.password,
		token: auth.result.token,
	});

	await os.alert({
		title: i18n.ts._accountDelete.started,
	});

	await signout();
}

function resetAllTips() {
	_resetAllTips();
	os.success();
}

function hideAllTips() {
	_hideAllTips();
	os.success();
}

async function readAllChatMessages() {
	await os.apiWithDialog('chat/read-all', {});
	updateCurrentAccount({ hasUnreadChatMessages: false });
	emitChatHomeInvalidated({
		reason: 'chat-read-all',
	});
}

function profileMenu(ev: MouseEvent) {
	os.popupMenu(getPreferencesProfileMenu(), ev.currentTarget ?? ev.target);
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: labels.advanced,
	icon: 'ti ti-dots',
}));
const links = [
	{ title: i18n.ts._settings.accountData, to: '/settings/account-data', icon: 'ti-folder' },
	{ title: i18n.ts._settings.serviceConnection, to: '/settings/connect', icon: 'ti-link' },
	{ title: i18n.ts._toolbox.backup, to: '/settings/profiles', icon: 'ti-device-mobile' },
];
const toolLinks = [
	{ title: i18n.ts.plugins, to: '/settings/plugin', icon: 'ti-plug' },
	{ title: i18n.ts.customCss, to: '/settings/custom-css', icon: 'ti-edit' },
];

</script>
