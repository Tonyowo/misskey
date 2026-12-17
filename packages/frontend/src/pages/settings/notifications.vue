<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker v-slot="{ isParentOfTarget }" path="/settings/notifications" :label="i18n.ts._communityPreferences.notify" :keywords="['notifications']" icon="ti ti-bell">
	<form @submit.prevent="savePreferences">
		<template v-for="type in primaryTypes" :key="type">
			<div v-if="isSimple(type)" :class="ui.toggle">
				<button type="button" class="_button" :class="ui.scope" :aria-label="labels[type] + ' · ' + labels.range" @click="expanded.add(type)">
					{{ labels[type] }} <i class="ti ti-chevron-down" aria-hidden="true"></i>
				</button>
				<input type="checkbox" role="switch" :aria-label="labels[type]" :checked="draft[type].type !== 'never'" :disabled="saving" @change="draft[type] = { type: draft[type].type === 'never' ? 'all' : 'never' }"/>
			</div>
			<label v-else :class="ui.field">{{ labels[type] }}
				<select v-model="draft[type]" :disabled="saving">
					<option v-for="choice in choices" :key="choice.label + (choice.value.type === 'list' ? choice.value.userListId : choice.value.type)" :value="choice.value">{{ choice.label }}</option>
				</select>
			</label>
		</template>
		<button type="submit" class="_buttonPrimary" :class="ui.save" :disabled="saving">{{ i18n.ts._communityAccount.save }}</button>
	</form>
	<details :class="ui.details" :open="isParentOfTarget">
		<summary>{{ i18n.ts.advancedSettings }}</summary>
		<div class="_gaps_m">
			<FormSection first>
				<template #label>{{ i18n.ts.notificationRecieveConfig }}</template>
				<div class="_gaps_s">
					<MkFolder v-for="type in additionalTypes" :key="type">
						<template #label>{{ i18n.ts._notification._types[type] }}</template>
						<template #suffix>
							{{
								$i.notificationRecieveConfig[type as (typeof configurableNotificationTypes)[number]]?.type === 'never' ? i18n.ts.none :
								$i.notificationRecieveConfig[type as (typeof configurableNotificationTypes)[number]]?.type === 'following' ? i18n.ts.following :
								$i.notificationRecieveConfig[type as (typeof configurableNotificationTypes)[number]]?.type === 'follower' ? i18n.ts.followers :
								$i.notificationRecieveConfig[type as (typeof configurableNotificationTypes)[number]]?.type === 'mutualFollow' ? i18n.ts.mutualFollow :
								$i.notificationRecieveConfig[type as (typeof configurableNotificationTypes)[number]]?.type === 'followingOrFollower' ? i18n.ts.followingOrFollower :
								$i.notificationRecieveConfig[type as (typeof configurableNotificationTypes)[number]]?.type === 'list' ? i18n.ts.userList :
								i18n.ts.all
							}}
						</template>

						<XNotificationConfig
							:userLists="userLists"
							:value="$i.notificationRecieveConfig[type] ?? { type: 'all' }"
							:configurableTypes="(onlyOnOrOffNotificationTypes as string[]).includes(type) ? ['all', 'never'] : undefined"
							@update="(res) => updateReceiveConfig(type, res)"
						/>
					</MkFolder>
				</div>
			</FormSection>

			<FormSection>
				<SearchMarker
					:keywords="['notify', 'hide', 'user']"
				>
					<MkFolder>
						<template #label><SearchLabel>{{ i18n.ts.notifyUsers }}</SearchLabel></template>
						<MkPagination v-slot="{items}" :paginator="notifyUserPaginator" withControl>
							<div class="_gaps_s">
								<div v-for="item in items" :key="item.id">
									<div :class="$style.userItemMain">
										<MkA :class="$style.userItemMainBody" :to="userPage(item.followee!)">
											<MkUserCardMini :user="item.followee!"/>
										</MkA>
										<button class="_button" :class="$style.notifyMenu" @click="showNotifyMenu(item.followee!, $event)"><i class="ti ti-dots"></i></button>
									</div>
								</div>
							</div>
						</MkPagination>
					</MkFolder>
				</SearchMarker>
			</FormSection>
			<FormSection>
				<div class="_gaps_m">
					<FormLink to="/settings/sounds">{{ i18n.ts.notificationSoundSettings }}</FormLink>
				</div>
			</FormSection>
			<FormSection>
				<div class="_gaps_s">
					<MkButton @click="readAllNotifications">{{ i18n.ts.markAsReadAllNotifications }}</MkButton>
					<MkButton @click="testNotification">{{ i18n.ts._notification.sendTestNotification }}</MkButton>
					<MkButton @click="flushNotification">{{ i18n.ts._notification.flushNotification }}</MkButton>
				</div>
			</FormSection>
			<FormSection>
				<template #label>{{ i18n.ts.pushNotification }}</template>

				<div class="_gaps_m">
					<MkPushNotificationAllowButton ref="allowButton"/>
					<MkSwitch :disabled="!pushRegistrationInServer" :modelValue="sendReadMessage" @update:modelValue="onChangeSendReadMessage">
						<template #label>{{ i18n.ts.sendPushNotificationReadMessage }}</template>
						<template #caption>{{ i18n.ts.sendPushNotificationReadMessageCaption }}</template>
					</MkSwitch>
				</div>
			</FormSection>
		</div>
	</details>
</SearchMarker>
</template>

<script lang="ts" setup>
import ui from './account.module.scss';
import { useTemplateRef, computed, ref, markRaw } from 'vue';
import { notificationTypes } from 'misskey-js';
import * as Misskey from 'misskey-js';
import XNotificationConfig from './notifications.notification-config.vue';
import type { NotificationConfig } from './notifications.notification-config.vue';
import FormLink from '@/components/form/link.vue';
import FormSection from '@/components/form/section.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { ensureSignin } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import MkPushNotificationAllowButton from '@/components/MkPushNotificationAllowButton.vue';
import { Paginator } from '@/utility/paginator.js';
import MkPagination from '@/components/MkPagination.vue';
import { userPage } from '@@/js/user.js';
import MkUserCardMini from '@/components/MkUserCardMini.vue';

const labels = i18n.ts._communityPreferences;

const $i = ensureSignin();

async function showNotifyMenu(user: Misskey.entities.UserDetailed, ev: PointerEvent) {
	os.popupMenu([{
		text: (user.notify === 'normal') ? i18n.ts.unnotifyNotes : i18n.ts.notifyNotes,
		icon: (user.notify === 'normal') ? 'ti ti-x' : 'ti ti-plus',
		action: async () => {
			await os.apiWithDialog('following/update', {
				userId: user.id,
				notify: user.notify === 'normal' ? 'none' : 'normal',
			}).then(() => {
				user.notify = user.notify === 'normal' ? 'none' : 'normal';
			});
		},
	}], ev.currentTarget ?? ev.target);
}

const notifyUserPaginator = markRaw(new Paginator('following/list', {
	limit: 10,
	params: {
		notification: true,
	},
}));

const nonConfigurableNotificationTypes = ['note', 'roleAssigned', 'followRequestAccepted', 'test', 'exportCompleted'] as const satisfies (typeof notificationTypes[number])[];

const configurableNotificationTypes = notificationTypes.filter(type => !nonConfigurableNotificationTypes.includes(type as any)) as Exclude<typeof notificationTypes[number], typeof nonConfigurableNotificationTypes[number]>[];

const onlyOnOrOffNotificationTypes = ['app', 'achievementEarned', 'login', 'createToken', 'scheduledNotePosted', 'scheduledNotePostFailed'] as const satisfies (typeof notificationTypes[number])[];

const allowButton = useTemplateRef('allowButton');
const pushRegistrationInServer = computed(() => allowButton.value?.pushRegistrationInServer);
const sendReadMessage = computed(() => pushRegistrationInServer.value?.sendReadMessage || false);
const userLists = await misskeyApi('users/lists/list');

async function readAllNotifications() {
	await os.apiWithDialog('notifications/mark-all-as-read', {});
}

async function updateReceiveConfig(type: typeof notificationTypes[number], value: NotificationConfig) {
	await os.apiWithDialog('i/update', {
		notificationRecieveConfig: {
			...$i.notificationRecieveConfig,
			[type]: value,
		},
	}).then(i => {
		$i.notificationRecieveConfig = i.notificationRecieveConfig;
	});
}

function onChangeSendReadMessage(v: boolean) {
	if (!pushRegistrationInServer.value) return;

	os.apiWithDialog('sw/update-registration', {
		endpoint: pushRegistrationInServer.value.endpoint,
		sendReadMessage: v,
	}).then(res => {
		if (!allowButton.value)	return;
		allowButton.value.pushRegistrationInServer = res;
	});
}

function testNotification(): void {
	misskeyApi('notifications/test-notification');
}

async function flushNotification() {
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts._notification.flushNotification,
		text: labels.clearNotificationsConfirm,
	});

	if (canceled) return;

	os.apiWithDialog('notifications/flush', {});
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: labels.notify,
	icon: 'ti ti-bell',
}));

const primaryTypes = ['reply', 'mention', 'reaction', 'renote', 'follow', 'chatRoomInvitationReceived'] as const;
const additionalTypes = configurableNotificationTypes.filter(type => !(primaryTypes as readonly string[]).includes(type));
type PrimaryType = typeof primaryTypes[number];
const draft = ref(Object.fromEntries(primaryTypes.map(type => [type, $i.notificationRecieveConfig[type] ?? { type: 'all' }])) as Record<PrimaryType, NotificationConfig>);
const choices: { label: string; value: NotificationConfig }[] = [
	{ label: labels.all, value: { type: 'all' } },
	{ label: labels.following, value: { type: 'following' } },
	{ label: i18n.ts.followers, value: { type: 'follower' } },
	{ label: i18n.ts.mutualFollow, value: { type: 'mutualFollow' } },
	{ label: i18n.ts.followingOrFollower, value: { type: 'followingOrFollower' } },
	...userLists.map(list => ({ label: i18n.ts.userList + ' · ' + list.name, value: { type: 'list' as const, userListId: list.id } })),
	{ label: labels.never, value: { type: 'never' } },
];

const expanded = ref(new Set<PrimaryType>());

function isSimple(type: PrimaryType) {
	return !expanded.value.has(type) && (type === 'follow' || type === 'chatRoomInvitationReceived') && ['all', 'never'].includes(draft.value[type].type);
}

const saving = ref(false);
let saved = { ...draft.value };

async function savePreferences() {
	if (saving.value) return;
	let changed = false;
	const next = { ...$i.notificationRecieveConfig };
	for (const type of primaryTypes) {
		const current = draft.value[type];
		const previous = saved[type];
		if (previous.type !== current.type || (current.type === 'list' && previous.type === 'list' && previous.userListId !== current.userListId)) {
			next[type] = current;
			changed = true;
		}
	}
	if (!changed) return os.success();
	saving.value = true;
	try {
		const updated = await os.apiWithDialog('i/update', { notificationRecieveConfig: next });
		$i.notificationRecieveConfig = updated.notificationRecieveConfig;
		saved = { ...draft.value };
	} finally {
		saving.value = false;
	}
}

</script>

<style lang="scss" module>
.userItemMain {
	display: flex;
}

.userItemMainBody {
	flex: 1;
	min-width: 0;
	margin-right: 8px;

	&:hover {
		text-decoration: none;
	}
}

.notifyMenu {
	width: 32px;
	height: 32px;
	align-self: center;
}
</style>
