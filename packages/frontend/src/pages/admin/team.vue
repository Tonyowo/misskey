<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" :class="$style.page">
		<small v-if="!iAmAdmin">{{ i18n.ts.permissionDeniedErrorDescription }}</small>
		<MkLoading v-else-if="loading"/>
		<MkError v-else-if="failed" @retry="load"/>
		<template v-else>
			<section class="_panel _gaps_s" :class="$style.panel">
				<header :class="$style.row">
					<strong><MkVerification kind="staff" aria-hidden="true"/> {{ i18n.ts.members }} · {{ members.size }}</strong>
					<MkButton rounded :primary="!selected" :disabled="busy" @click="choose">
						<i class="ti ti-user-plus" aria-hidden="true"></i> {{ selected ? t.select : t.add }}
					</MkButton>
				</header>
				<small>{{ t.help }}</small>
				<div v-if="selected" class="_gaps_s" :class="$style.form">
					<div :class="$style.row">
						<MkAvatar :user="selected" :class="$style.avatar"/>
						<div :class="$style.identity">
							<strong><MkUserName :user="selected"/></strong>
							<small>@{{ selected.username }}</small>
						</div>
					</div>
					<small>{{ t.hint }}</small>
					<MkSelect v-model="duration" :items="periods" :disabled="busy"><template #label>{{ i18n.ts.period }}</template></MkSelect>
					<div class="_buttons">
						<MkButton rounded primary :disabled="busy || duplicate" @click="appoint">{{ duplicate ? t.duplicate : t.add }}</MkButton>
						<MkButton rounded :disabled="busy" @click="selected = undefined">{{ i18n.ts.cancel }}</MkButton>
					</div>
				</div>
			</section>
			<section v-for="kind in kinds" :key="kind" class="_panel _gaps_s" :class="$style.panel">
				<strong>{{ label(kind) }} · {{ groups[kind].length }}</strong>
				<small>{{ kind === 'admin' ? t.admin : t.hint }}</small>
				<article v-for="member in groups[kind]" :key="member.user.id" :class="$style.member">
					<MkAvatar :user="member.user" :class="$style.avatar"/>
					<div :class="$style.identity">
						<MkA :to="`/admin/user/${member.user.id}`"><strong><MkUserName :user="member.user"/></strong></MkA>
						<small>@{{ member.user.username }}<template v-if="member.user.host">@{{ member.user.host }}</template></small>
					</div>
					<div :class="$style.grants">
						<div v-for="grant in member.grants" :key="grant.id" :class="$style.row">
							<small>
								{{ grant.role ? grantName(grant.role) : t.owner }}
								<template v-if="grant.role"> · {{ grant.expiresAt ? i18n.ts.period + ' ' + new Date(grant.expiresAt).toLocaleString() : i18n.ts.indefinitely }}</template>
							</small>
							<button v-if="grant.role && canRemove(member, grant.role)" class="_button" :class="$style.remove" :disabled="busy" :aria-label="t.remove + ' · @' + member.user.username + ' · ' + grantName(grant.role)" @click="remove(member, grant.role)">{{ t.remove }}</button>
						</div>
					</div>
				</article>
				<small v-if="!groups[kind].length" :class="$style.empty">{{ i18n.ts.noUsers }}</small>
			</section>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onUnmounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { $i, iAmAdmin } from '@/i.js';
import * as os from '@/os.js';
import { genId } from '@/utility/id.js';
import { rolesCache } from '@/cache.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkVerification from '@/components/MkVerification.vue';
import MkButton from '@/components/MkButton.vue';
import MkSelect from '@/components/MkSelect.vue';

const t = i18n.ts._team;
const kinds = ['staff', 'admin'] as const;
type Level = typeof kinds[number];
type Grant = { id: string; role: entities.Role | null; expiresAt?: string | null };
type Member = { user: entities.UserLite; grants: Grant[]; level: Level };
const label = (kind: Level) => kind === 'admin' ? i18n.ts.administrator : t.staff;

function grantName(role: entities.Role) {
	const levelName = t.staff;
	return role.name === levelName ? levelName : role.name + ' · ' + levelName;
}

const periods = [
	{ label: i18n.ts.indefinitely, value: 0 },
	{ label: i18n.ts.oneHour, value: 1 },
	{ label: i18n.ts.oneDay, value: 24 },
	{ label: i18n.ts.oneWeek, value: 168 },
	{ label: i18n.ts.oneMonth, value: 720 },
];
const duration = ref(0);
const busy = ref(false);
const loading = ref(true);
const failed = ref(false);
const selected = shallowRef<entities.UserLite>();
const members = shallowRef(new Map<string, Member>());
const groups = computed(() => {
	const result: Record<Level, Member[]> = { admin: [], staff: [] };
	for (const member of members.value.values()) result[member.level].push(member);
	return result;
});
const duplicate = computed(() => !!selected.value && members.value.has(selected.value.id));

// A confirmation or user picker opened before leaving must stay invalid even after a cached return.
let session = new AbortController();
onDeactivated(() => {
	session.abort();
	selected.value = undefined;
	busy.value = false;
});
onUnmounted(() => session.abort());
onActivated(() => {
	if (!session.signal.aborted) return;
	session = new AbortController();
	void load();
});

async function load() {
	const { signal } = session;
	if (!iAmAdmin || signal.aborted) return;
	loading.value = true;
	failed.value = false;
	try {
		const [roles, owners] = await Promise.all([
			misskeyApi('admin/roles/list', {}, undefined, signal),
			misskeyApi('admin/show-users', { state: 'root' }, undefined, signal),
		]);
		// Match RoleService: legacy administrator and conditional roles grant no team access.
		const result = new Map<string, Member>();
		for (const user of owners) result.set(user.id, { user, level: 'admin', grants: [{ id: user.id, role: null }] });
		for (const role of roles.filter(r => r.target === 'manual' && r.isModerator && !r.isAdministrator)) {
			let untilId: string | undefined;
			for (;;) {
				if (signal.aborted) return;
				const rows = await misskeyApi('admin/roles/users', { roleId: role.id, limit: 100, untilId }, undefined, signal);
				for (const { id, user, expiresAt } of rows) {
					const member: Member = result.get(user.id) ?? { user, level: 'staff', grants: [] };
					if (member.level === 'admin') continue;
					member.grants.push({ id, role, expiresAt });
					result.set(user.id, member);
				}
				if (rows.length < 100) break;
				untilId = rows[rows.length - 1].id;
			}
		}
		if (signal.aborted) return;
		members.value = result;
	} catch {
		if (!signal.aborted) failed.value = true;
	} finally {
		if (!signal.aborted) loading.value = false;
	}
}

function unavailableReason(user: entities.UserLite) {
	if (user.host != null || user.id === $i?.id || members.value.get(user.id)?.level === 'admin') return i18n.ts.permissionDeniedError;
	if (user.username.includes('.')) return i18n.ts.isSystemAccount;
	if ('isSuspended' in user && user.isSuspended) return i18n.ts.userSuspended;
	if ('isDeleted' in user && user.isDeleted) return i18n.ts.accountDeleted;
	return null;
}

async function choose() {
	const { signal } = session;
	if (!iAmAdmin || signal.aborted || busy.value) return;
	const user = await os.selectUser({ localOnly: true });
	if (signal.aborted || busy.value) return;
	const reason = unavailableReason(user);
	if (reason != null) return os.alert({ type: 'error', text: reason });
	selected.value = user;
	duration.value = 0;
}

async function appoint() {
	const user = selected.value;
	if (!user || busy.value) return;
	const { signal } = session;
	const allowed = () => iAmAdmin && !signal.aborted && user === selected.value && !duplicate.value && unavailableReason(user) == null;
	if (!allowed()) return;
	const name = t.staff;
	const hours = duration.value;
	let refresh = false;
	busy.value = true;
	try {
		if ((await os.confirm({ type: 'warning', title: '@' + user.username + ' · ' + name,
			text: t.hint + '\n' + periods.find(p => p.value === hours)?.label })).canceled || !allowed()) return;
		refresh = true;
		// Never grant a custom role with additional permissions based on its name alone.
		const roles = await os.apiWithDialog('admin/roles/list', {});
		if (!allowed()) return;
		const role = roles.find(r => r.name === name && r.target === 'manual' && r.isAdministrator === false && r.isModerator === true &&
			!r.canEditMembersByModerator && !r.isPublic && !r.preserveAssignmentOnMoveAccount &&
			Object.values(r.policies).every(p => p.useDefault))
			?? await os.apiWithDialog('admin/roles/create', {
				name, description: '', isAdministrator: false, isModerator: true, color: null, iconUrl: null,
				target: 'manual', condFormula: { id: genId(), type: 'isRemote' } as unknown as Record<string, never>, isPublic: false, asBadge: false,
				canEditMembersByModerator: false, displayOrder: 0, policies: {}, preserveAssignmentOnMoveAccount: false,
			});
		rolesCache.delete();
		if (!allowed() || role.isAdministrator !== false || !role.isModerator || role.target !== 'manual') return;
		await os.apiWithDialog('admin/roles/assign', { roleId: role.id, userId: user.id, expiresAt: hours ? Date.now() + hours * 3600000 : null });
		if (signal.aborted) return;
		selected.value = undefined;
		duration.value = 0;
	} catch {
		// Mutation errors are displayed by apiWithDialog.
	} finally {
		if (!signal.aborted) {
			busy.value = false;
			if (refresh) await load();
		}
	}
}

function canRemove(member: Member, role: entities.Role) {
	return iAmAdmin && member.level === 'staff' && member.user.id !== $i?.id && members.value.get(member.user.id) === member &&
		role.target === 'manual' && role.isModerator && !role.isAdministrator;
}

async function remove(member: Member, role: entities.Role) {
	const { signal } = session;
	if (!canRemove(member, role) || signal.aborted || busy.value) return;
	const user = member.user;
	let refresh = false;
	busy.value = true;
	try {
		if ((await os.confirm({ type: 'warning', title: t.remove + ' · @' + user.username + ' · ' + grantName(role), text: t.revoked })).canceled || signal.aborted || !canRemove(member, role)) return;
		refresh = true;
		await os.apiWithDialog('admin/roles/unassign', { roleId: role.id, userId: user.id });
		rolesCache.delete();
	} catch {
		// apiWithDialog reports errors.
	} finally {
		if (!signal.aborted) {
			busy.value = false;
			if (refresh) await load();
		}
	}
}

void load();
definePage(() => ({ title: t.title, icon: 'ti ti-shield-check' }));
</script>

<style lang="scss" module>
.page { --MI_SPACER-w: 740px; container-type: inline-size; }
.panel {
	padding: clamp(14px, 3vw, 22px);
	overflow-wrap: anywhere;
	small { line-height: 1.6; }
}
.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}
.member, .form {
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 12px;
}
.member {
	display: grid;
	grid-template-columns: 44px minmax(110px, 1fr) minmax(0, 1.3fr);
	align-items: center;
	gap: 8px 12px;
}
.avatar { width: 44px; height: 44px; flex: none; }
.identity {
	flex: 1;
	min-width: 0;
	> * { display: block; }
	small { margin-top: 2px; }
}
.grants { min-width: 0; }
.remove {
	flex: none;
	color: var(--MI_THEME-error);
	border-radius: 24px;
	padding: 0 12px;
	min-height: 44px;
	font-size: .9em;
	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}
.empty { text-align: center; padding-block: 8px; }
@container (max-width: 520px) {
	.member { grid-template-columns: 44px minmax(0, 1fr); }
	.grants { grid-column: 1 / -1; }
}
</style>
