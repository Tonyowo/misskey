<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker :class="ui.organized" path="/settings/notifications" :label="i18n.ts._communityPreferences.notify" :keywords="['notifications']" icon="ti ti-bell">
	<form @submit.prevent="savePreferences">
		<component :is="index === 0 ? 'div' : 'details'" v-for="(group, index) in groups" :key="group.title" :class="index === 0 ? undefined : ui.details">
			<h2 v-if="index === 0" :class="ui.sectionTitle"><i :class="group.icon" aria-hidden="true"></i>{{ group.title }}</h2>
			<summary v-else>
				<span :class="ui.sectionTitle"><i :class="group.icon" aria-hidden="true"></i>{{ group.title }}</span>
			</summary>
			<label v-for="type in group.types" :key="type" :class="ui.choice">
				{{ typeLabel(type) }}
				<select v-model="draft[type]" :disabled="saving">
					<option v-for="choice in choicesFor(type)" :key="choice.value.type === 'list' ? 'list:' + choice.value.userListId : choice.value.type" :value="choice.value">{{ choice.label }}</option>
				</select>
			</label>
		</component>
		<details :class="ui.details">
			<summary><span :class="ui.sectionTitle"><i class="ti ti-bell" aria-hidden="true"></i>{{ labels.moreAlerts }}</span></summary>
			<label v-for="type in additionalTypes" :key="type" :class="ui.choice">
				{{ i18n.ts._notification._types[type] }}
				<select v-model="draft[type]" :disabled="saving">
					<option v-for="choice in choicesFor(type)" :key="choice.value.type === 'list' ? 'list:' + choice.value.userListId : choice.value.type" :value="choice.value">{{ choice.label }}</option>
				</select>
			</label>
		</details>
		<div v-if="edited.length" :class="ui.pendingSave">
			<button type="submit" class="_buttonPrimary" :class="ui.save" :disabled="saving">{{ i18n.ts._communityAccount.save }}</button>
		</div>
	</form>
	<SearchMarker v-slot="section" :label="i18n.ts._communityPreferences.alertDisplay">
		<details :class="ui.details" :open="section.isParentOfTarget">
			<summary>{{ labels.alertDisplay }}</summary>
			<div class="_gaps_m">
				<SearchMarker :keywords="['group']">
					<MkPreferenceContainer k="useGroupedNotifications">
						<MkSwitch v-model="useGroupedNotifications">
							<template #label><SearchLabel>{{ i18n.ts.useGroupedNotifications }}</SearchLabel></template>
						</MkSwitch>
					</MkPreferenceContainer>
				</SearchMarker>

				<SearchMarker :keywords="['position']">
					<MkPreferenceContainer k="notificationPosition">
						<MkRadios
							v-model="notificationPosition"
							:options="[
								{ value: 'leftTop', label: i18n.ts.leftTop, icon: 'ti ti-align-box-left-top' },
								{ value: 'rightTop', label: i18n.ts.rightTop, icon: 'ti ti-align-box-right-top' },
								{ value: 'leftBottom', label: i18n.ts.leftBottom, icon: 'ti ti-align-box-left-bottom' },
								{ value: 'rightBottom', label: i18n.ts.rightBottom, icon: 'ti ti-align-box-right-bottom' },
							]"
						>
							<template #label><SearchLabel>{{ i18n.ts.position }}</SearchLabel></template>
						</MkRadios>
					</MkPreferenceContainer>
				</SearchMarker>

				<SearchMarker :keywords="['stack', 'axis', 'direction']">
					<MkPreferenceContainer k="notificationStackAxis">
						<MkRadios
							v-model="notificationStackAxis"
							:options="[
								{ value: 'vertical', label: i18n.ts.vertical, icon: 'ti ti-carousel-vertical' },
								{ value: 'horizontal', label: i18n.ts.horizontal, icon: 'ti ti-carousel-horizontal' },
							]"
						>
							<template #label><SearchLabel>{{ i18n.ts.stackAxis }}</SearchLabel></template>
						</MkRadios>
					</MkPreferenceContainer>
				</SearchMarker>

				<MkButton v-if="prefer.r.devMode.value" @click="previewNotification">{{ i18n.ts._notification.checkNotificationBehavior }}</MkButton>
			</div>
		</details>
	</SearchMarker>
	<SearchMarker v-slot="section" :label="i18n.ts.advancedSettings">
		<details :class="ui.details" :open="section.isParentOfTarget">
			<summary>{{ i18n.ts.advancedSettings }}</summary>
			<div class="_gaps_m">
				<FormSection>
					<SearchMarker
						v-slot="users"
						:keywords="['notify', 'hide', 'user']"
					>
						<MkFolder :defaultOpen="users.isParentOfTarget">
							<template #label><SearchLabel>{{ i18n.ts.notifyUsers }}</SearchLabel></template>
							<MkPagination v-slot="{items}" :paginator="notifyUserPaginator" withControl>
								<div class="_gaps_s">
									<div v-for="item in items" :key="item.id">
										<div :class="$style.userItemMain">
											<MkA :class="$style.userItemMainBody" :to="userPage(item.followee!)">
												<MkUserCardMini :user="item.followee!"/>
											</MkA>
											<button class="_button" :class="$style.notifyMenu" :disabled="updating.has(item.followee!.id)" :aria-label="item.followee!.notify === 'normal' ? i18n.ts.unnotifyNotes : i18n.ts.notifyNotes" @click="toggleNotify(item.followee!)">
												<i :class="item.followee!.notify === 'normal' ? 'ti ti-bell' : 'ti ti-bell-off'" aria-hidden="true"></i>
											</button>
										</div>
									</div>
								</div>
							</MkPagination>
						</MkFolder>
					</SearchMarker>
				</FormSection>
				<FormSection>
					<div class="_gaps_s">
						<MkButton v-if="prefer.r.devMode.value" @click="testNotification">{{ i18n.ts._notification.sendTestNotification }}</MkButton>
						<MkButton danger @click="flushNotification">{{ i18n.ts._notification.flushNotification }}</MkButton>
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
</SearchMarker>
</template>

<script lang="ts" setup>
import ui from './account.module.scss';
import { useTemplateRef, computed, ref, markRaw } from 'vue';
import { notificationTypes } from 'misskey-js';
import * as Misskey from 'misskey-js';
import MkPreferenceContainer from '@/components/MkPreferenceContainer.vue';
import MkRadios from '@/components/MkRadios.vue';
import { prefer } from '@/preferences.js';
import type { NotificationConfig } from './notifications.notification-config.vue';
import FormSection from '@/components/form/section.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { globalEvents } from '@/events.js';
import { claimAchievement } from '@/utility/achievements.js';
import { genId } from '@/utility/id.js';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { settingsSession } from './session.js';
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
const checkSession = settingsSession($i);

const updating = ref(new Set<string>());

async function toggleNotify(user: Misskey.entities.UserDetailed) {
	if (updating.value.has(user.id)) return;
	updating.value.add(user.id);
	const notify = user.notify === 'normal' ? 'none' : 'normal';
	try {
		await os.apiWithDialog('following/update', { userId: user.id, notify });
		user.notify = notify;
	} catch {
		// apiWithDialog reports the failure. Keep the previous state.
	} finally {
		updating.value.delete(user.id);
	}
}

const notifyUserPaginator = markRaw(new Paginator('following/list', {
	limit: 10,
	params: {
		notification: true,
	},
}));

const nonConfigurableNotificationTypes = ['note', 'roleAssigned', 'followRequestAccepted', 'test', 'exportCompleted'] as const satisfies (typeof notificationTypes[number])[];

const configurableNotificationTypes = notificationTypes.filter(type => !nonConfigurableNotificationTypes.includes(type as any)) as Exclude<typeof notificationTypes[number], typeof nonConfigurableNotificationTypes[number]>[];

const binaryTypes = new Set<string>(['app', 'achievementEarned', 'login', 'createToken', 'scheduledNotePosted', 'scheduledNotePostFailed', 'abuseReportResolved']);
const useGroupedNotifications = prefer.model('useGroupedNotifications');
const notificationPosition = prefer.model('notificationPosition');
const notificationStackAxis = prefer.model('notificationStackAxis');
const allowButton = useTemplateRef('allowButton');
const pushRegistrationInServer = computed(() => allowButton.value?.pushRegistrationInServer);
const sendReadMessage = computed(() => pushRegistrationInServer.value?.sendReadMessage || false);
const userLists = await misskeyApi('users/lists/list').catch(() => []);

let smashCount = 0;
let smashTimer: number | null = null;

function previewNotification(): void {
	const notification: Misskey.entities.Notification = {
		id: genId(),
		createdAt: new Date().toUTCString(),
		type: 'test',
		isRead: false,
	};

	globalEvents.emit('clientNotification', notification);

	// セルフ通知破壊 実績関連
	smashCount++;
	if (smashCount >= 10) {
		claimAchievement('smashTestNotificationButton');
		smashCount = 0;
	}
	if (smashTimer) {
		window.clearTimeout(smashTimer);
	}
	smashTimer = window.setTimeout(() => {
		smashCount = 0;
	}, 300);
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
	void os.apiWithDialog('notifications/test-notification', {});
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

type AlertType = typeof configurableNotificationTypes[number];
const groups: { title: string; icon: string; types: AlertType[] }[] = [
	{ title: labels.socialAlerts, icon: 'ti ti-message-circle', types: ['reply', 'mention', 'reaction', 'renote', 'quote'] },
	{ title: labels.relationAlerts, icon: 'ti ti-users', types: $i.policies.chatAvailability === 'unavailable' ? ['follow', 'receiveFollowRequest'] : ['follow', 'receiveFollowRequest', 'chatRoomInvitationReceived'] },
	{ title: i18n.ts._kuping.name, icon: 'ti ti-star', types: ['workReply', 'workLike'] },
];

function typeLabel(type: AlertType) {
	if (type === 'quote') return labels.quoteAlert;
	if (type === 'renote') return labels.directRenote;
	if (type === 'reply' || type === 'mention' || type === 'reaction' || type === 'follow' || type === 'chatRoomInvitationReceived') return labels[type];
	return i18n.ts._notification._types[type];
}

const primaryTypes = groups.flatMap(group => group.types);
const additionalTypes = configurableNotificationTypes.filter(type => type !== 'chatRoomInvitationReceived' && !primaryTypes.includes(type));
const alertTypes = [...primaryTypes, ...additionalTypes];
const draft = ref(Object.fromEntries(alertTypes.map(type => [type, $i.notificationRecieveConfig[type] ?? { type: 'all' }])) as Record<AlertType, NotificationConfig>);
const choices: { label: string; value: NotificationConfig }[] = [
	{ label: labels.all, value: { type: 'all' } },
	{ label: labels.following, value: { type: 'following' } },
	{ label: i18n.ts._communityAccount.followersOnly, value: { type: 'follower' } },
	{ label: i18n.ts.mutualFollow, value: { type: 'mutualFollow' } },
	{ label: i18n.ts.followingOrFollower, value: { type: 'followingOrFollower' } },
	...userLists.map(list => ({ label: i18n.ts.userList + ' · ' + list.name, value: { type: 'list' as const, userListId: list.id } })),
	{ label: labels.never, value: { type: 'never' } },
];

const binaryChoices: typeof choices = [
	{ label: i18n.ts.enabled, value: { type: 'all' } },
	{ label: labels.never, value: { type: 'never' } },
];

function choicesFor(type: AlertType) {
	const current = saved.value[type];
	if (current.type === 'list' && !userLists.some(list => list.id === current.userListId)) {
		return [...choices, { label: i18n.ts.userList + ' · ' + i18n.ts.unavailable, value: current }];
	}

	return additionalTypes.includes(type) && binaryTypes.has(type) && (current.type === 'all' || current.type === 'never') ? binaryChoices : choices;
}

const saving = ref(false);
const saved = ref({ ...draft.value });
const edited = computed(() => alertTypes.filter(type => {
	const current = draft.value[type];
	const previous = saved.value[type];
	return previous.type !== current.type || (current.type === 'list' && previous.type === 'list' && previous.userListId !== current.userListId);
}));

async function savePreferences() {
	if (!checkSession()) return;
	if (saving.value || !edited.value.length) return;
	const next: Partial<Record<AlertType, NotificationConfig>> = { ...$i.notificationRecieveConfig };
	for (const type of edited.value) next[type] = draft.value[type];
	saving.value = true;
	try {
		const updated = await os.apiWithDialog('i/update', { notificationRecieveConfig: next });
		$i.notificationRecieveConfig = updated.notificationRecieveConfig;
		saved.value = { ...draft.value };
	} catch {
		// apiWithDialog reports the error. Keep unsaved changes available for retry.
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
	width: 44px;
	height: 44px;
	align-self: center;
}
</style>
