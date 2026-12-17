<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" :class="$style.page">
		<MkLoading v-if="loading"/>
		<MkButton v-else-if="failed" rounded @click="load">{{ i18n.ts.retry }}</MkButton>
		<template v-else>
			<section class="_panel _gaps" :class="$style.panel">
				<strong><i class="ti ti-shield-plus" aria-hidden="true"></i> {{ t.add }}</strong>
				<MkButton rounded :disabled="busy" @click="choose">{{ selected ? '@' + selected.username : t.select }}</MkButton>
				<div class="_buttons">
					<MkButton v-for="kind in kinds" :key="kind" rounded :disabled="busy" :primary="kind === level" :aria-pressed="kind === level" @click="level = kind">{{ label(kind) }}</MkButton>
				</div>
				<small>{{ level === 'admin' ? t.admin : t.hint }}</small>
				<MkSelect v-model="duration" :items="periods" :disabled="busy"><template #label>{{ i18n.ts.period }}</template></MkSelect>
				<MkButton rounded primary :disabled="busy || !selected || duplicate" @click="appoint">{{ duplicate ? t.duplicate : t.add }}</MkButton>
			</section>
			<section v-for="kind in kinds" :key="kind" class="_panel _gaps" :class="$style.panel">
				<strong>{{ label(kind) }} · {{ new Set(groups[kind].map(m => m.user.id)).size }}</strong>
				<div v-for="member in groups[kind]" :key="member.id" :class="$style.member">
					<MkAvatar :user="member.user" :class="$style.avatar"/>
					<div :class="$style.info">
						<MkUserName :user="member.user" :nowrap="true"/>
						<small>@{{ member.user.username }} · {{ member.role?.name ?? t.owner }}</small>
						<small v-if="member.expiresAt">{{ i18n.ts.period }} · {{ new Date(member.expiresAt).toLocaleString() }}</small>
					</div>
					<MkButton v-if="member.role && member.user.id !== $i?.id" rounded danger :disabled="busy" @click="remove(member)">{{ t.remove }}</MkButton>
				</div>
				<small v-if="!groups[kind].length">{{ i18n.ts.nothing }}</small>
			</section>
			<section v-if="conditional.length" class="_panel _gaps_s" :class="$style.panel">
				<strong>{{ i18n.ts._role.conditionalRoles }}</strong>
				<MkA v-for="role in conditional" :key="role.id" :to="'/admin/roles/' + role.id">{{ role.name }} · {{ label(role.isAdministrator ? 'admin' : 'staff') }}</MkA>
			</section>
			<MkA to="/admin/roles"><i class="ti ti-settings" aria-hidden="true"></i> {{ i18n.ts.roles }}</MkA>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { genId } from '@/utility/id.js';
import { rolesCache } from '@/cache.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkButton from '@/components/MkButton.vue';
import MkSelect from '@/components/MkSelect.vue';

const t = i18n.ts._team;
const kinds = ['staff', 'admin'] as const;
type Level = typeof kinds[number];
type Member = { id: string; user: entities.UserLite; role: entities.Role | null; expiresAt?: string | null };
const label = (kind: Level) => kind === 'admin' ? i18n.ts.administrator : t.staff;
const periods = [
	{ label: i18n.ts.indefinitely, value: 0 },
	{ label: i18n.ts.oneHour, value: 1 },
	{ label: i18n.ts.oneDay, value: 24 },
	{ label: i18n.ts.oneWeek, value: 168 },
	{ label: i18n.ts.oneMonth, value: 720 },
];
const level = ref<Level>('staff');
const duration = ref(0);
const busy = ref(false);
const loading = ref(true);
const failed = ref(false);
const selected = shallowRef<entities.UserLite>();
const conditional = shallowRef<entities.Role[]>([]);
const groups = shallowRef<Record<Level, Member[]>>({ admin: [], staff: [] });
const duplicate = computed(() => groups.value[level.value].some(m => m.user.id === selected.value?.id) ||
	(level.value === 'staff' && groups.value.admin.some(m => m.user.id === selected.value?.id)));

async function load() {
	loading.value = true;
	failed.value = false;
	try {
		const [roles, owners] = await Promise.all([misskeyApi('admin/roles/list', {}), misskeyApi('admin/show-users', { state: 'root' })]);
		const result: Record<Level, Member[]> = { admin: owners.map(user => ({ user, id: user.id, role: null })), staff: [] };
		for (const role of roles.filter(r => r.target === 'manual' && (r.isAdministrator || r.isModerator))) {
			let untilId: string | undefined;
			for (;;) {
				const rows = await misskeyApi('admin/roles/users', { roleId: role.id, limit: 100, untilId });
				result[role.isAdministrator ? 'admin' : 'staff'].push(...rows.map(row => ({ ...row, role })));
				if (rows.length < 100) break;
				untilId = rows[rows.length - 1].id;
			}
		}
		conditional.value = roles.filter(r => r.target === 'conditional' && (r.isAdministrator || r.isModerator));
		groups.value = result;
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

async function choose() {
	selected.value = await os.selectUser({ localOnly: true });
}

async function appoint() {
	const user = selected.value;
	if (!user || user.host || user.id === $i?.id || busy.value || duplicate.value) return;
	const admin = level.value === 'admin';
	const name = label(level.value);
	busy.value = true;
	try {
		if ((await os.confirm({ type: 'warning', title: '@' + user.username + ' · ' + name,
			text: (admin ? t.admin : t.hint) + '\n' + periods.find(p => p.value === duration.value)?.label })).canceled) return;
		// Never grant a custom role with additional permissions based on its name alone.
		const roles = await os.apiWithDialog('admin/roles/list', {});
		const role = roles.find(r => r.name === name && r.target === 'manual' && r.isAdministrator === admin && r.isModerator === !admin &&
			!r.canEditMembersByModerator && !r.isPublic && !r.preserveAssignmentOnMoveAccount &&
			Object.values(r.policies).every(p => p.useDefault))
			?? await os.apiWithDialog('admin/roles/create', {
				name, description: '', isAdministrator: admin, isModerator: !admin, color: null, iconUrl: null,
				target: 'manual', condFormula: { id: genId(), type: 'isRemote' } as unknown as Record<string, never>, isPublic: false, asBadge: false,
				canEditMembersByModerator: false, displayOrder: 0, policies: {}, preserveAssignmentOnMoveAccount: false,
			});
		rolesCache.delete();
		await os.apiWithDialog('admin/roles/assign', { roleId: role.id, userId: user.id, expiresAt: duration.value ? Date.now() + duration.value * 3600000 : null });
		selected.value = undefined;
		level.value = 'staff';
		duration.value = 0;
	} catch {
		// Mutation errors are displayed by apiWithDialog.
	} finally {
		busy.value = false;
		await load();
	}
}

async function remove(member: Member) {
	if (!member.role || busy.value) return;
	busy.value = true;
	try {
		if ((await os.confirm({ type: 'warning', title: t.remove + ' · @' + member.user.username + ' · ' + member.role.name, text: t.revoked })).canceled) return;
		await os.apiWithDialog('admin/roles/unassign', { roleId: member.role.id, userId: member.user.id });
		rolesCache.delete();
	} catch {
		// apiWithDialog reports errors.
	} finally {
		busy.value = false;
		await load();
	}
}

void load();
definePage(() => ({ title: t.title, icon: 'ti ti-shield-check' }));
</script>

<style lang="scss" module>
.page { max-width: 720px; margin: auto; }
.panel {
	padding: clamp(14px, 3vw, 24px);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 16px;
}
.panel strong { font-size: 1.05em; }
.panel strong i { color: var(--MI_THEME-accent); }
.member { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; border-top: 1px solid var(--MI_THEME-divider); padding-top: 14px; }
.avatar { width: 42px; height: 42px; }
.info { flex: 1 1 130px; min-width: 0; overflow: hidden; overflow-wrap: anywhere; }
.info small { display: block; margin-top: 4px; color: var(--MI_THEME-fg); }
</style>
