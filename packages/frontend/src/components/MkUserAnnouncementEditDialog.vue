<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialog"
	:width="400"
	@close="!saving && dialog?.close()"
	@esc="!saving && dialog?.close()"
	@closed="emit('closed')"
>
	<template v-if="announcement" #header>{{ announcement.title }}</template>
	<template v-else #header>{{ i18n.ts._communityPanel.announcement }}</template>

	<div>
		<div class="_spacer" style="--MI_SPACER-min: 20px; --MI_SPACER-max: 28px;">
			<div class="_gaps_m" :inert="saving">
				<MkUserCardMini :user="user" :withChart="false"/>
				<MkInput v-model="title">
					<template #label>{{ i18n.ts.title }}</template>
				</MkInput>
				<MkTextarea v-model="text">
					<template #label>{{ i18n.ts.text }}</template>
				</MkTextarea>
				<MkRadios
					v-model="icon"
					:options="[
						{ value: 'info', icon: 'ti ti-info-circle' },
						{ value: 'warning', icon: 'ti ti-alert-triangle', iconStyle: 'color: var(--MI_THEME-warn);' },
						{ value: 'error', icon: 'ti ti-circle-x', iconStyle: 'color: var(--MI_THEME-error);' },
						{ value: 'success', icon: 'ti ti-check', iconStyle: 'color: var(--MI_THEME-success);' },
					]"
				>
					<template #label>{{ i18n.ts.icon }}</template>
				</MkRadios>
				<MkRadios
					v-model="display"
					:options="[
						{ value: 'normal', label: i18n.ts.normal },
						{ value: 'banner', label: i18n.ts.banner },
						{ value: 'dialog', label: i18n.ts.dialog },
					]"
				>
					<template #label>{{ i18n.ts.display }}</template>
				</MkRadios>
				<MkInput v-model="autoArchiveAt" type="datetime-local">
					<template #label>{{ i18n.ts._announcement.autoArchiveAt }}</template>
					<template #caption>{{ i18n.ts._announcement.autoArchiveAtDescription }}</template>
				</MkInput>
				<MkSwitch v-model="needConfirmationToRead">
					{{ i18n.ts._announcement.needConfirmationToRead }}
					<template #caption>{{ i18n.ts._announcement.needConfirmationToReadDescription }}</template>
				</MkSwitch>
				<div v-if="announcement" class="_buttons">
					<MkButton v-if="announcement.isActive || !announcement.reads" rounded @click="toggleArchive">
						<i :class="announcement.isActive ? 'ti ti-archive' : 'ti ti-restore'"></i> {{ announcement.isActive ? i18n.ts.archive : i18n.ts.unarchive }}
					</MkButton>
					<MkButton rounded danger @click="del"><i class="ti ti-trash"></i> {{ i18n.ts.delete }}</MkButton>
				</div>
			</div>
		</div>
	</div>
	<template #footer>
		<MkButton primary rounded full :disabled="saving || !title.trim() || !text.trim()" @click="done">{{ props.announcement ? i18n.ts.update : i18n.ts.create }}</MkButton>
	</template>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { ref, useTemplateRef } from 'vue';
import * as Misskey from 'misskey-js';
import type { ApiWithDialogCustomErrors } from '@/os.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import * as os from '@/os.js';
import { iAmAdmin, iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
import MkTextarea from '@/components/MkTextarea.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkRadios from '@/components/MkRadios.vue';
import { formatDateTimeString } from '@/utility/format-time-string.js';

type AdminAnnouncementType = Misskey.entities.AdminAnnouncementsListResponse[number];

const props = defineProps<{
	user: Misskey.entities.User,
	announcement?: AdminAnnouncementType,
}>();

const emit = defineEmits<{
	(ev: 'done'): void,
	(ev: 'closed'): void
}>();

const dialog = useTemplateRef('dialog');
const saving = ref(false);
const title = ref(props.announcement ? props.announcement.title : '');
const text = ref(props.announcement ? props.announcement.text : '');
const icon = ref(props.announcement ? props.announcement.icon : 'info');
const display = ref(props.announcement ? props.announcement.display : 'dialog');
const needConfirmationToRead = ref(props.announcement ? props.announcement.needConfirmationToRead : false);
const initialAutoArchiveAt = props.announcement?.autoArchiveAt ? formatDateTimeString(new Date(props.announcement.autoArchiveAt), 'yyyy-MM-ddTHH:mm') : '';
const autoArchiveAt = ref(initialAutoArchiveAt);

const createAnnouncementErrors: ApiWithDialogCustomErrors = {
	'2a892bd5-487d-46a2-a5fe-3d85ad51defe': {
		title: i18n.ts._announcement.autoArchiveAt,
		text: i18n.ts._announcement.autoArchiveAtMustBeInFuture,
	},
};

async function submit(action: () => Promise<unknown>) {
	if (saving.value || !iAmModerator || !props.user.id || props.user.host != null || props.user.username.includes('.') ||
		(!iAmAdmin && props.user.isStaff) || (props.announcement && props.announcement.userId !== props.user.id)) return;
	saving.value = true;
	try {
		await action();
		emit('done');
		dialog.value?.close();
	} catch {
		// apiWithDialog displays the error. Keep the current edits for a retry.
	} finally {
		saving.value = false;
	}
}

async function done() {
	if (!title.value.trim() || !text.value.trim()) return;
	const existing = props.announcement;
	const autoArchiveAtMs = existing?.autoArchiveAt != null && autoArchiveAt.value === initialAutoArchiveAt
		? new Date(existing.autoArchiveAt).getTime()
		: autoArchiveAt.value === '' ? null : new Date(autoArchiveAt.value).getTime();
	if (autoArchiveAtMs != null && (Number.isNaN(autoArchiveAtMs) || ((!existing || autoArchiveAt.value !== initialAutoArchiveAt) && autoArchiveAtMs <= Date.now()))) {
		await os.alert({
			type: 'error',
			title: i18n.ts._announcement.autoArchiveAt,
			text: i18n.ts._announcement.autoArchiveAtMustBeInFuture,
		});
		return;
	}

	const params = {
		title: title.value,
		text: text.value,
		icon: icon.value,
		display: display.value,
		needConfirmationToRead: needConfirmationToRead.value,
		autoArchiveAt: autoArchiveAtMs,
	};

	if (existing) {
		// Preserve read state and never reactivate archived items by editing their expiry.
		await submit(() => os.apiWithDialog('admin/announcements/update', {
			...params, id: existing.id, ...(existing.isActive ? {} : { isActive: false }),
		}));
	} else {
		await submit(() => os.apiWithDialog('admin/announcements/create', {
			...params, imageUrl: null, userId: props.user.id,
		}, undefined, createAnnouncementErrors));
	}
}

async function toggleArchive() {
	const item = props.announcement;
	if (!item || (!item.isActive && item.reads > 0)) return;
	const { canceled } = await os.confirm({
		type: 'warning',
		title: item.isActive ? i18n.ts.archive : i18n.ts.unarchive,
		text: '@' + props.user.username + ' · ' + item.title,
		plainText: true,
	});
	if (canceled) return;
	await submit(() => os.apiWithDialog('admin/announcements/update', {
		id: item.id,
		isActive: !item.isActive,
		autoArchiveAt: !item.isActive && item.autoArchiveAt && Date.parse(item.autoArchiveAt) <= Date.now() ? null : undefined,
	}));
}

async function del() {
	const item = props.announcement;
	if (!item) return;
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.delete,
		text: i18n.tsx.removeAreYouSure({ x: '@' + props.user.username + ' · ' + item.title }),
		plainText: true,
	});
	if (canceled) return;
	await submit(() => os.apiWithDialog('admin/announcements/delete', { id: item.id }));
}
</script>
