<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" style="--MI_SPACER-w: 660px; --MI_SPACER-min: 12px; --MI_SPACER-max: 24px;">
		<MkInfo v-if="!info">{{ t.protectedAccount }}</MkInfo>
		<template v-else>
			<section class="_panel _gaps" :class="$style.panel">
				<div :class="$style.identity">
					<MkAvatar :class="$style.avatar" :user="user" indicator link preview/>
					<div :class="$style.body">
						<strong><MkUserName :user="user"/></strong>
						<div :class="$style.muted">@{{ acct(user) }}</div>
						<div v-if="!isSystem" :class="$style.states">
							<MkA v-if="iAmAdmin && (info.isAdministrator || info.isModerator)" to="/admin/team" :title="i18n.ts._team.title">
								{{ access }} <i class="ti ti-chevron-right" aria-hidden="true"></i>
							</MkA>
							<span v-else>{{ access }}</span>
							<span v-if="info.isSuspended" :class="$style.suspended">{{ t.suspended }}</span>
							<span v-if="info.isSilenced" :class="$style.silenced">{{ t.silenced }}</span>
						</div>
					</div>
					<button class="_button" :class="$style.copy" :aria-label="i18n.ts.copyUserId" :title="i18n.ts.copyUserId + ' · ' + user.id" @click="copyToClipboard(user.id)">
						<i class="ti ti-copy" aria-hidden="true"></i>
					</button>
				</div>
				<dl v-if="!isSystem" :class="$style.stats">
					<div>
						<dt>{{ user.host ? i18n.ts.registeredAt : i18n.ts.registeredDate }}</dt>
						<dd><MkTime :time="user.createdAt" mode="detail"/></dd>
					</div>
					<div v-if="!user.host">
						<dt>{{ i18n.ts.lastActiveDate }}</dt>
						<dd><MkTime v-if="info.lastActiveDate" :time="info.lastActiveDate" mode="detail"/><template v-else>{{ i18n.ts.unknown }}</template></dd>
					</div>
					<div>
						<dt>{{ i18n.ts.notes }}</dt>
						<dd>{{ user.notesCount }}</dd>
					</div>
				</dl>
				<div v-if="showVerification" :class="$style.verification">
					<div :class="$style.body">
						<strong v-if="user.verification"><MkVerification :kind="user.verification.kind" aria-hidden="true"/> {{ verification[user.verification.kind] }}</strong>
						<strong v-else>{{ verification.title }} · {{ verification.unverified }}</strong>
						<div v-if="user.verification" :class="$style.muted">{{ displayVerification(user.verification.kind, user.verification.description) }}</div>
						<div v-if="user.canPublishSubtitles" :class="$style.muted">{{ i18n.ts._subtitles.permission }}</div>
					</div>
					<MkA v-if="canVerify" :class="$style.manage" :to="`/admin/verification?userId=${encodeURIComponent(user.id)}`">
						{{ info.isSuspended ? verification.revoke : user.verification ? verification.edit : verification.grant }}
						<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</MkA>
				</div>
				<MkInfo v-if="isSystem">{{ i18n.ts.isSystemAccount }}</MkInfo>
				<MkInfo v-else-if="!canModerate">{{ t.protectedAccount }}</MkInfo>
				<FormLink v-if="user.host" :to="'/instance-info/' + user.host">{{ i18n.ts.instanceInfo }}</FormLink>
			</section>

			<MkFolder v-if="canModerate" :canPage="false" :defaultOpen="!!moderationNote">
				<template #icon><i class="ti ti-notes"></i></template>
				<template #label>{{ i18n.ts.moderationNote }}</template>
				<div class="_gaps_s">
					<MkTextarea v-model="moderationNote" :ariaLabel="i18n.ts.moderationNote" :disabled="saving">
						<template #caption>{{ t.noteAccess }}</template>
					</MkTextarea>
					<MkButton v-if="moderationNote !== info.moderationNote" rounded primary :disabled="saving" @click="saveNote">{{ i18n.ts.save }}</MkButton>
				</div>
			</MkFolder>

			<div v-if="canModerate && !user.host" class="_panel" :class="$style.panel">
				<MkDiscipline :key="user.id" :userId="user.id" :account="'@' + acct(user)"/>
			</div>

			<MkFolder v-if="canViewSecurity" :canPage="false" @closed="hideIps">
				<template #icon><i class="ti ti-shield-lock"></i></template>
				<template #label>{{ i18n.ts._communityAccount.security }}</template>
				<div class="_gaps">
					<div v-if="info.email" :class="$style.line">
						<span>{{ info.email }}</span>
						<small>{{ info.emailVerified ? i18n.ts.emailVerified : i18n.ts._communityProtection.verify }}</small>
					</div>
					<div v-if="canRecover" class="_buttons">
						<MkButton rounded @click="resetPassword"><i class="ti ti-key"></i> {{ i18n.ts.resetPassword }}</MkButton>
						<MkButton rounded @click="unsetMfa"><i class="ti ti-shield"></i> {{ i18n.ts.unsetMfa }}</MkButton>
					</div>
					<button v-if="!showIps" class="_textButton" @click="loadIps">{{ i18n.ts._communityProtection.showIp }}</button>
					<template v-else>
						<button class="_textButton" @click="hideIps">{{ i18n.ts._communityProtection.hideIp }}</button>
						<MkLoading v-if="loadingIps"/>
						<MkButton v-else-if="!ips" rounded @click="loadIps">{{ i18n.ts.retry }}</MkButton>
						<small v-else-if="!ips.length">{{ i18n.ts.noHistory }}</small>
						<template v-else>
							<small>{{ t.ipDate }}</small>
							<div v-for="record in ips" :key="record.ip" :class="$style.line">
								<span class="_monospace">{{ record.ip }}</span>
								<small><MkTime :time="record.createdAt" mode="detail"/></small>
							</div>
						</template>
					</template>
				</div>
			</MkFolder>

			<MkFolder v-if="canModerate" :canPage="false">
				<template #icon><i class="ti ti-alert-triangle" :class="$style.silenced"></i></template>
				<template #label>{{ i18n.ts.operations }}</template>
				<div class="_gaps">
					<MkSwitch :modelValue="info.isSuspended" :disabled="changing" :ariaLabel="i18n.ts._discipline.lock" @update:modelValue="toggleSuspend">
						{{ i18n.ts._discipline.lock }}
						<template #caption>{{ i18n.ts._discipline.lockHint }}</template>
					</MkSwitch>
					<div class="_buttons">
						<MkButton rounded danger @click="unsetImage('avatar')"><i class="ti ti-user-circle"></i> {{ i18n.ts.unsetUserAvatar }}</MkButton>
						<MkButton v-if="user.bannerUrl" rounded danger @click="unsetImage('banner')"><i class="ti ti-photo"></i> {{ i18n.ts.unsetUserBanner }}</MkButton>
					</div>
					<MkButton v-if="iAmAdmin" rounded danger @click="deleteAccount"><i class="ti ti-trash"></i> {{ i18n.ts.deleteAccount }}</MkButton>
				</div>
			</MkFolder>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onUnmounted, ref } from 'vue';
import type { entities } from 'misskey-js';
import MkTextarea from '@/components/MkTextarea.vue';
import MkDiscipline from '@/components/MkDiscipline.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import FormLink from '@/components/form/link.vue';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkInfo from '@/components/MkInfo.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { acct } from '@@/js/user.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { displayVerification } from '@/utility/verification-description.js';
import MkVerification from '@/components/MkVerification.vue';
import { ensureSignin, iAmAdmin } from '@/i.js';

const $i = ensureSignin();
const t = i18n.ts._communityPanel;
const verification = i18n.ts._accountVerification;
const props = defineProps<{ userId: string }>();

async function fetchUser() {
	const [[user], info] = await Promise.all([
		misskeyApi('users/show', { userIds: [props.userId] }),
		misskeyApi('admin/show-user', { userId: props.userId }).catch(err => {
			if (err?.code === 'PROTECTED_ACCOUNT') return null;
			throw err;
		}),
	]);
	if (!user || user.id !== props.userId) throw new Error(i18n.ts.noSuchUser);
	return { user, info };
}

const result = await fetchUser();
const user = ref(result.user);
const info = ref(result.info);
const isSystem = computed(() => user.value.host == null && user.value.username.includes('.'));
const access = computed(() => {
	if (info.value?.isAdministrator) return i18n.ts.administrator;
	if (info.value?.isModerator) return t.staff;
	return user.value.verification ? t.noManagement : t.member;
});
const canModerate = computed(() => info.value != null && !isSystem.value && !info.value.isAdministrator && !info.value.isModerator && user.value.id !== $i.id);
const showVerification = computed(() => info.value != null && !isSystem.value && user.value.host == null && !('isDeleted' in user.value && user.value.isDeleted));
const canVerify = computed(() => iAmAdmin && showVerification.value && (!info.value?.isSuspended || !!user.value.verification));
const canViewSecurity = computed(() => info.value != null && iAmAdmin && !isSystem.value && user.value.host == null);
const canRecover = computed(() => canViewSecurity.value && !info.value?.isAdministrator && user.value.id !== $i.id);
const changing = ref(false);
const saving = ref(false);
const moderationNote = ref(info.value?.moderationNote ?? '');
const ips = ref<entities.AdminGetUserIpsResponse>();
const showIps = ref(false);
const loadingIps = ref(false);
let ipRequest = 0;
let session = 0;
let inactive = false;

// The confirmation dialog can outlive this page, including a cached round trip.
function isCurrent(current: number) {
	return current === session && !inactive;
}

async function refreshUser() {
	const current = session;
	const result = await fetchUser();
	if (!isCurrent(current)) return;
	if (moderationNote.value === (info.value?.moderationNote ?? '')) moderationNote.value = result.info?.moderationNote ?? '';
	user.value = result.user;
	info.value = result.info;
}

async function saveNote() {
	if (!info.value || !canModerate.value || saving.value || moderationNote.value === info.value.moderationNote) return;
	saving.value = true;
	const text = moderationNote.value;
	try {
		await misskeyApi('admin/update-user-note', { userId: user.value.id, text });
		info.value.moderationNote = text;
		os.toast(i18n.ts.saved);
	} catch {
		os.alert({ type: 'error', text: i18n.ts.tryAgain });
	} finally {
		saving.value = false;
	}
}

function hideIps() {
	ipRequest++;
	loadingIps.value = false;
	showIps.value = false;
	ips.value = undefined;
}

function leavePage() {
	session++;
	inactive = true;
	changing.value = false;
	hideIps();
}

onDeactivated(leavePage);
onUnmounted(leavePage);
onActivated(() => {
	if (!inactive) return;
	inactive = false;
	const current = session;
	void refreshUser().catch(() => {
		if (isCurrent(current)) os.toast(i18n.ts.tryAgain);
	});
});

async function loadIps() {
	if (!canViewSecurity.value) return;
	const request = ++ipRequest;
	loadingIps.value = true;
	showIps.value = true;
	try {
		const records = await misskeyApi('admin/get-user-ips', { userId: user.value.id });
		if (request === ipRequest) ips.value = records;
	} catch {
		if (request === ipRequest) ips.value = undefined;
	} finally {
		if (request === ipRequest) loadingIps.value = false;
	}
}

async function resetPassword() {
	if (!canRecover.value) return;
	const current = session;
	const confirm = await os.confirm({
		type: 'warning',
		title: '@' + acct(user.value),
		text: i18n.ts.resetPasswordConfirm,
	});
	if (confirm.canceled || !isCurrent(current) || !canRecover.value) return;
	const { password } = await os.apiWithDialog('admin/reset-password', {
		userId: user.value.id,
	});
	if (!isCurrent(current) || !canRecover.value) return;
	os.alert({
		type: 'success',
		text: i18n.tsx.newPasswordIs({ password }),
	});
}

async function unsetMfa() {
	if (!canRecover.value) return;
	const current = session;
	const confirm = await os.confirm({
		type: 'warning',
		title: '@' + acct(user.value),
		text: i18n.ts.unsetMfaConfirm,
	});
	if (confirm.canceled || !isCurrent(current) || !canRecover.value) return;
	await os.apiWithDialog('admin/unset-mfa', {
		userId: user.value.id,
	});
}

async function toggleSuspend(v: boolean) {
	if (changing.value || !canModerate.value || !info.value || v === info.value.isSuspended) return;
	const current = session;
	changing.value = true;
	try {
		const confirm = await os.confirm({
			type: 'warning',
			title: '@' + acct(user.value),
			text: v ? i18n.ts.suspendConfirm : i18n.ts.unsuspendConfirm,
		});
		if (confirm.canceled || !isCurrent(current) || !canModerate.value || !info.value || v === info.value.isSuspended) return;
		await os.apiWithDialog(v ? 'admin/suspend-user' : 'admin/unsuspend-user', { userId: user.value.id });
		if (isCurrent(current) && info.value) info.value.isSuspended = v;
	} finally {
		if (isCurrent(current)) changing.value = false;
	}
}

async function unsetImage(kind: 'avatar' | 'banner') {
	if (!canModerate.value) return;
	const current = session;
	const confirm = await os.confirm({
		type: 'warning',
		title: '@' + acct(user.value),
		text: kind === 'avatar' ? i18n.ts.unsetUserAvatarConfirm : i18n.ts.unsetUserBannerConfirm,
	});
	if (confirm.canceled || !isCurrent(current) || !canModerate.value) return;
	await os.apiWithDialog(kind === 'avatar' ? 'admin/unset-user-avatar' : 'admin/unset-user-banner', { userId: user.value.id });
	if (isCurrent(current)) await refreshUser();
}

async function deleteAccount() {
	if (!canModerate.value || !iAmAdmin) return;
	const current = session;
	const confirm = await os.confirm({
		type: 'warning',
		danger: true,
		title: '@' + acct(user.value),
		okText: i18n.ts.continue,
		text: i18n.ts.deleteAccountConfirm,
	});
	if (confirm.canceled || !isCurrent(current) || !canModerate.value || !iAmAdmin) return;

	const typed = await os.inputText({
		text: i18n.tsx.typeToConfirm({ x: user.value?.username }),
	});
	if (typed.canceled || !isCurrent(current) || !canModerate.value || !iAmAdmin) return;

	if (typed.result === user.value?.username) {
		await os.apiWithDialog('admin/delete-account', {
			userId: user.value.id,
		});
	} else {
		os.alert({
			type: 'error',
			text: i18n.ts.invalidValue,
		});
	}
}

definePage(() => ({
	title: t.userActions,
	icon: 'ti ti-user-exclamation',
}));
</script>

<style lang="scss" module>
.panel {
	padding: clamp(14px, 3vw, 22px);
}

.identity, .line, .verification {
	display: flex;
	align-items: center;
	gap: 12px;
}

.line {
	flex-wrap: wrap;
	justify-content: space-between;
	overflow-wrap: anywhere;
}

.avatar {
	flex: none;
	width: 52px;
	height: 52px;
}

.body {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
}

.muted, .stats dt {
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.88em;
	line-height: 1.6;
}

.states {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	margin-top: 5px;

	> span, > a {
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
		border-radius: 999px;
		padding: 3px 9px;
		font-size: 0.82em;
	}

	> .suspended {
		color: var(--MI_THEME-error);
	}
}

.states > .silenced, .silenced {
	color: var(--MI_THEME-warn);
}

.verification {
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 12px;

	strong { font-size: .95em; }
	.muted { margin-top: 3px; white-space: pre-line; }
}

.manage {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	border-radius: 999px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
	font-size: .9em;
	padding: 0 14px;
	min-height: 44px;
	max-width: 45%;
	overflow-wrap: anywhere;

	&:hover { text-decoration: none; background: var(--MI_THEME-buttonHoverBg); }
}

.copy {
	min-height: 40px;
	width: 40px;
	border-radius: 50%;
	color: var(--MI_THEME-accent);

	&:hover {
		background: var(--MI_THEME-accentedBg);
	}
}

.stats {
	display: flex;
	gap: 12px 24px;
	flex-wrap: wrap;
	padding-top: 12px;
	margin: 0;
	border-top: 1px solid var(--MI_THEME-divider);

	> div {
		flex: auto;
	}

	dd {
		margin: 0;
		font-size: 0.93em;
	}

	@media (max-width: 600px) {
		display: grid;
		gap: 7px;
		> div {
			display: flex;
			align-items: baseline;
			justify-content: space-between;
			gap: 8px;
		}
		dt { flex: none; max-width: 40%; }
		dd { text-align: end; overflow-wrap: anywhere; }
	}
}
</style>
