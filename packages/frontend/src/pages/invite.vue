<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div v-if="!instance.disableRegistration" class="_gaps_m" :class="tools.page">
		<MkInfo>{{ i18n.ts._toolbox.openInvite }}</MkInfo>
		<div :class="tools.summary">
			<div class="_gaps_s">
				<strong>{{ instanceName }}</strong>
				<span class="_selectable">{{ url }}</span>
			</div>
		</div>
		<MkButton primary rounded :class="tools.primary" @click="copyToClipboard(url)"><i class="ti ti-link" aria-hidden="true"></i> {{ i18n.ts.copyLink }}</MkButton>
	</div>
	<div v-else-if="!canInvite" class="_spacer">
		<MkInfo>{{ i18n.ts._toolbox.noInvite }}</MkInfo>
	</div>
	<div v-else :class="tools.page">
		<div class="_gaps_m" style="text-align: center;">
			<div v-if="resetCycle && inviteLimit">{{ i18n.tsx.inviteLimitResetCycle({ time: resetCycle, limit: inviteLimit }) }}</div>
			<MkButton inline primary rounded :class="tools.primary" :disabled="creating || currentInviteLimit !== null && currentInviteLimit <= 0" @click="create"><i class="ti ti-user-plus"></i> {{ i18n.ts.createInviteCode }}</MkButton>
			<div v-if="currentInviteLimit !== null">{{ i18n.tsx.createLimitRemaining({ limit: currentInviteLimit }) }}</div>

			<MkPagination :paginator="paginator">
				<template #default="{ items }">
					<div class="_gaps_s">
						<MkInviteCode v-for="item in items" :key="item.id" :invite="item" :onDeleted="deleted"/>
					</div>
				</template>
			</MkPagination>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw, ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { i18n } from '@/i18n.js';
import { instanceName, url } from '@@/js/config.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import tools from './tools.module.scss';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import MkPagination from '@/components/MkPagination.vue';
import MkInviteCode from '@/components/MkInviteCode.vue';
import { definePage } from '@/page.js';
import { instance } from '@/instance.js';
import { $i } from '@/i.js';
import { Paginator } from '@/utility/paginator.js';

const canInvite = computed(() => $i?.policies?.canInvite === true);
const currentInviteLimit = ref<null | number>(null);
const inviteLimit = computed(() => $i?.policies?.inviteLimit ?? 0);
const inviteLimitCycle = computed(() => $i?.policies?.inviteLimitCycle ?? 0);

const paginator = markRaw(new Paginator('invite/list', {
	limit: 10,
}));

const resetCycle = computed<null | string>(() => {
	if (!inviteLimitCycle.value) return null;

	const minutes = inviteLimitCycle.value;
	if (minutes < 60) return minutes + i18n.ts._time.minute;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return hours + i18n.ts._time.hour;
	return Math.floor(hours / 24) + i18n.ts._time.day;
});

const creating = ref(false);

async function create() {
	if (creating.value || !canInvite.value || !instance.disableRegistration) return;
	creating.value = true;
	try {
		const ticket = await os.apiWithDialog('invite/create', {});
		os.alert({
			type: 'success',
			title: i18n.ts.inviteCodeCreated,
			text: ticket.code,
		});
		paginator.prepend(ticket);
		await update();
	} finally {
		creating.value = false;
	}
}

function deleted(id: string) {
	paginator.removeItem(id);
	update();
}

async function update() {
	currentInviteLimit.value = (await misskeyApi('invite/limit')).remaining;
}

watch([canInvite, () => instance.disableRegistration, inviteLimit, inviteLimitCycle], () => {
	currentInviteLimit.value = null;
	if (instance.disableRegistration && canInvite.value) void update().catch(() => {});
}, { immediate: true });

definePage(() => ({
	title: i18n.ts._toolbox.inviteFriends,
	icon: 'ti ti-user-plus',
}));
</script>
