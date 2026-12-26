<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer" style="--MI_SPACER-w: 900px;">
		<SearchMarker path="/admin/abuse-report-notification-recipient" :label="i18n.ts._communityPanel.recipients" :keywords="[i18n.ts.notificationSetting]" icon="ti ti-bell" :class="$style.root" class="_gaps_m">
			<div :class="$style.addButton">
				<MkButton primary rounded @click="onAddButtonClicked">
					<span class="ti ti-plus"></span> {{ i18n.ts._abuseReport._notificationRecipient.createRecipient }}
				</MkButton>
			</div>
			<div v-if="recipients.length" :class="$style.subMenus" class="_gaps_s">
				<MkSelect v-model="filterMethod" :items="filterMethodDef" style="flex: 1">
					<template #label>{{ i18n.ts._abuseReport._notificationRecipient.recipientType }}</template>
				</MkSelect>
				<MkInput v-model="filterText" type="search" style="flex: 1">
					<template #label>{{ i18n.ts._abuseReport._notificationRecipient.keywords }}</template>
				</MkInput>
			</div>

			<MkLoading v-if="loading"/>
			<MkResult v-else-if="failed" type="error">
				<button type="button" class="_textButton" @click="fetchRecipients">{{ i18n.ts.retry }}</button>
			</MkResult>
			<MkResult v-else-if="!filteredRecipients.length" type="empty" emptyIcon="ti-bell"/>
			<div v-else :class="$style.recipients" class="_gaps_s">
				<XRecipient
					v-for="r in filteredRecipients"
					:key="r.id"
					:entity="r"
					@edit="onEditButtonClicked"
					@delete="onDeleteButtonClicked"
				/>
			</div>
		</SearchMarker>
	</div>
</PageWithHeader>
</template>

<script setup lang="ts">
import { entities } from 'misskey-js';
import { computed, defineAsyncComponent, onMounted, ref } from 'vue';
import XRecipient from './notification-recipient.item.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { useMkSelect } from '@/composables/use-mkselect.js';

const recipients = ref<entities.AbuseReportNotificationRecipient[]>([]);

const {
	model: filterMethod,
	def: filterMethodDef,
} = useMkSelect({
	items: [
		{ label: i18n.ts.all, value: null },
		{ label: i18n.ts._abuseReport._notificationRecipient._recipientType.mail, value: 'email' },
		{ label: i18n.ts._abuseReport._notificationRecipient._recipientType.webhook, value: 'webhook' },
	],
	initialValue: null,
});
const filterText = ref<string>('');

const loading = ref(true);
const failed = ref(false);
const filteredRecipients = computed(() => {
	const method = filterMethod.value;
	const text = filterText.value.trim().toLowerCase();
	return recipients.value.filter(it => {
		if (method && it.method !== method) return false;
		return !text || [it.name, it.systemWebhook?.name, it.user?.name, it.user?.username]
			.some(keyword => keyword?.toLowerCase().includes(text));
	});
});

definePage(() => ({ title: i18n.ts._communityPanel.recipients, icon: 'ti ti-bell' }));

async function onAddButtonClicked() {
	await showEditor('create');
}

async function onEditButtonClicked(id: string) {
	await showEditor('edit', id);
}

async function onDeleteButtonClicked(id: string) {
	const res = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.delete,
		title: i18n.ts._abuseReport._notificationRecipient.deleteConfirm,
	});
	if (!res.canceled) {
		await misskeyApi('admin/abuse-report/notification-recipient/delete', { id: id });
		await fetchRecipients();
	}
}

async function showEditor(mode: 'create' | 'edit', id?: string) {
	const { needLoad } = await new Promise<{ needLoad: boolean }>(async resolve => {
		const { dispose } = os.popup(
			defineAsyncComponent(() => import('./notification-recipient.editor.vue')),
			{
				mode,
				id,
			},
			{
				submitted: () => {
					resolve({ needLoad: true });
				},
				canceled: () => {
					resolve({ needLoad: false });
				},
				closed: () => {
					dispose();
				},
			},
		);
	});

	if (needLoad) {
		await fetchRecipients();
	}
}

let requestId = 0;

async function fetchRecipients() {
	const id = ++requestId;
	loading.value = true;
	failed.value = false;
	try {
		const result = await misskeyApi('admin/abuse-report/notification-recipient/list', {
			method: ['email', 'webhook'],
		});
		if (id !== requestId) return;
		recipients.value = result.sort((a, b) => (a.method + a.id).localeCompare(b.method + b.id));
	} catch {
		if (id === requestId) failed.value = true;
	} finally {
		if (id === requestId) loading.value = false;
	}
}

onMounted(fetchRecipients);
</script>

<style module lang="scss">
.root {
	display: flex;
	flex-direction: column;
	justify-content: center;
	align-items: stretch;
}

.addButton {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
}

.subMenus {
	display: flex;
	flex-direction: row;
	justify-content: space-between;
	align-items: flex-end;
	flex-wrap: wrap;

	> * { min-width: min(100%, 200px); }
}

.recipients {
	display: flex;
	flex-direction: column;
	justify-content: flex-start;
	align-items: stretch;
}
</style>
