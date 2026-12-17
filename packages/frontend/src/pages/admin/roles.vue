<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 700px;">
		<div class="_gaps">
			<MkFolder>
				<template #label>{{ i18n.ts._role.baseRole }}</template>
				<template v-if="iAmAdmin" #footer>
					<MkButton primary rounded :disabled="saving" @click="updateBaseRole">{{ i18n.ts.save }}</MkButton>
				</template>
				<div class="_gaps_s">
					<MkInfo v-if="iAmAdmin">{{ i18n.ts._toolbox.defaultAccess }}</MkInfo>
					<MkButton v-if="iAmAdmin && (!policies.canSearchNotes || !policies.canSearchUsers || policies.canInvite)" :disabled="saving" @click="restoreAccess">{{ i18n.ts._toolbox.restoreAccess }}</MkButton>
					<template v-if="iAmAdmin && showLimitPreset">
						<MkInfo>{{ i18n.ts._toolbox.limitPresetHint }}</MkInfo>
						<MkButton :disabled="saving" @click="restoreLimits">{{ i18n.ts._toolbox.limitPreset }}</MkButton>
					</template>
					<MkInput v-model="baseRoleQ" type="search">
						<template #prefix><i class="ti ti-search"></i></template>
					</MkInput>

					<XPolicyEditor
						v-model:rolePolicies="policies"
						:isBaseRole="true"
						:readonly="!iAmAdmin || saving"
						:roleQuery="baseRoleQ"
					/>
				</div>
			</MkFolder>
			<MkButton v-if="iAmAdmin" primary rounded @click="create"><i class="ti ti-plus"></i> {{ i18n.ts._role.new }}</MkButton>
			<div class="_gaps_s">
				<MkFoldableSection>
					<template #header>{{ i18n.ts._role.manualRoles }}</template>
					<div class="_gaps_s">
						<MkRolePreview v-for="role in roles.filter(x => x.target === 'manual')" :key="role.id" :role="role" :forModeration="true"/>
					</div>
				</MkFoldableSection>
				<MkFoldableSection>
					<template #header>{{ i18n.ts._role.conditionalRoles }}</template>
					<div class="_gaps_s">
						<MkRolePreview v-for="role in roles.filter(x => x.target === 'conditional')" :key="role.id" :role="role" :forModeration="true"/>
					</div>
				</MkFoldableSection>
			</div>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import { iAmAdmin } from '@/i.js';
import { refreshCurrentAccount } from '@/accounts.js';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkButton from '@/components/MkButton.vue';
import MkRolePreview from '@/components/MkRolePreview.vue';
import XPolicyEditor from './roles.policy-editor.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { fetchInstance } from '@/instance.js';
import MkFoldableSection from '@/components/MkFoldableSection.vue';
import { useRouter } from '@/router.js';
import { deepClone } from '@/utility/clone.js';

const router = useRouter();
const baseRoleQ = ref('');

const roles = await misskeyApi('admin/roles/list');

const policies = ref(deepClone((await fetchInstance(true)).policies));
const saving = ref(false);

// This preset deliberately excludes driveCapacityMb and file types.
const limitPreset = { maxFileSizeMb: 100, noteDraftLimit: 30, scheduledNoteLimit: 5, clipLimit: 30, noteEachClipsLimit: 1000 };
const showLimitPreset = computed(() => (Object.keys(limitPreset) as (keyof typeof limitPreset)[]).some(key => policies.value[key] !== limitPreset[key]));

function restoreLimits() {
	Object.assign(policies.value, limitPreset);
}

function restoreAccess() {
	Object.assign(policies.value, { canSearchNotes: true, canSearchUsers: true, canInvite: false });
}

async function updateBaseRole() {
	if (!iAmAdmin || saving.value) return;
	saving.value = true;
	try {
		await os.apiWithDialog('admin/roles/update-default-policies', {
			// @ts-expect-error The generated schema describes policies as an empty object.
			policies: policies.value,
		});
		await Promise.all([fetchInstance(true), refreshCurrentAccount()]);
	} finally {
		saving.value = false;
	}
}

function create() {
	router.push('/admin/roles/new');
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts.roles,
	icon: 'ti ti-badges',
}));
</script>

<style lang="scss" module>

</style>
