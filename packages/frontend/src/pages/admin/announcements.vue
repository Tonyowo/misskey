<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 900px;">
		<div class="_gaps">
			<div class="_panel" :class="$style.tabs" role="group" :aria-label="i18n.ts.filter">
				<button v-for="status in statuses" :key="status" class="_button" :disabled="!recipient && (loading || loadingMore || saving)" :aria-pressed="activeStatus === status" @click="switchList(status)">{{ status === 'active' ? i18n.ts.enabled : i18n.ts.archived }}</button>
				<button v-if="iAmModerator" class="_button" :class="$style.choose" :disabled="saving" :title="i18n.ts._visibility.specifiedDescription" @click="chooseRecipient"><i class="ti ti-user-search" aria-hidden="true"></i> {{ i18n.ts._visibility.specified }}</button>
			</div>
			<MkInfo v-if="!recipient && announcementsStatus === 'active' && announcements.length > 5" warn>{{ i18n.ts._announcement.tooManyActiveAnnouncementDescription }}</MkInfo>

			<details v-if="!recipient && announcementsStatus === 'active'">
				<summary style="cursor: pointer;">{{ i18n.ts._communitySeason.create }}</summary>
				<p>{{ i18n.ts._communitySeason.hint }}</p>
				<MkSelect v-model="category" :items="categoryItems">
					<template #label>{{ i18n.ts.category }}</template>
				</MkSelect>
				<div class="_buttons">
					<MkButton :disabled="loading" rounded @click="add(category ? '【活动】【' + category + '】' : '【活动】')"><i class="ti ti-calendar-event"></i> {{ i18n.ts._communityLayout.eventLabel }}</MkButton>
					<MkButton v-for="kind in seasonCategories" :key="kind.key" :disabled="loading" rounded @click="add(kind.prefix)">
						<i :class="kind.icon" aria-hidden="true"></i> {{ i18n.ts._communitySeason[kind.key] }}
					</MkButton>
				</div>
			</details>

			<template v-if="recipient && recipientList">
				<div class="_panel" :class="$style.recipient">
					<div>
						<strong>{{ i18n.ts.recipient }} · @{{ recipient.username }}</strong>
						<small>{{ i18n.ts._visibility.specifiedDescription }}</small>
					</div>
					<MkButton rounded @click="recipient = undefined"><i class="ti ti-arrow-back-up"></i> {{ i18n.ts.global }}</MkButton>
				</div>
				<MkPagination :key="recipient.id + recipientStatus" :paginator="recipientList">
					<template #default>
						<button v-for="item in recipientItems" :key="item.id" class="_button _panel" :class="$style.recipient" @click="editUserAnnouncement(item)">
							<div>
								<strong>{{ item.title }}</strong>
								<small>
									<MkTime :time="item.createdAt" mode="detail"/> · {{ item.reads > 0 ? i18n.ts.messageRead : item.silence ? i18n.ts._announcement.silence : i18n.ts.unread }}
								</small>
							</div>
							<i class="ti ti-chevron-right" aria-hidden="true"></i>
						</button>
					</template>
				</MkPagination>
			</template>
			<MkLoading v-else-if="loading"/>

			<template v-else>
				<MkFolder v-for="announcement in announcements" :key="announcement.id ?? announcement._id" :defaultOpen="announcement.id == null">
					<template #label>{{ announcement.title }}</template>
					<template #icon>
						<i v-if="announcement.icon === 'info'" class="ti ti-info-circle"></i>
						<i v-else-if="announcement.icon === 'warning'" class="ti ti-alert-triangle" style="color: var(--MI_THEME-warn);"></i>
						<i v-else-if="announcement.icon === 'error'" class="ti ti-circle-x" style="color: var(--MI_THEME-error);"></i>
						<i v-else-if="announcement.icon === 'success'" class="ti ti-check" style="color: var(--MI_THEME-success);"></i>
					</template>
					<template #caption>
						<span :class="$style.announcementText">{{ announcement.text }}</span>
						<span v-if="announcement.autoArchiveAt" :class="$style.autoArchiveAt">
							<i class="ti ti-calendar-time" aria-hidden="true"></i> {{ i18n.ts._announcement.autoArchiveAt }} · {{ announcement.autoArchiveAt.replace('T', ' ') }}
						</span>
					</template>
					<template #footer>
						<div :class="$style.actions">
							<MkButton rounded primary full :disabled="saving || !announcement.title.trim() || !announcement.text.trim()" @click="save(announcement)"><i class="ti ti-device-floppy"></i> {{ i18n.ts.save }}</MkButton>
							<MkButton v-if="announcement.id != null" :disabled="saving" rounded :aria-label="i18n.ts.more" @click="manage(announcement, $event)"><i class="ti ti-dots"></i> {{ i18n.ts.more }}</MkButton>
							<MkButton v-else rounded :disabled="saving" @click="discard(announcement)">{{ i18n.ts.cancel }}</MkButton>
						</div>
					</template>

					<div class="_gaps" :inert="saving">
						<MkInput v-model="announcement.title">
							<template #label>{{ i18n.ts.title }}</template>
							<template #caption>{{ i18n.ts._communityGrowth.eventHint }}</template>
						</MkInput>
						<MkTextarea v-model="announcement.text" mfmAutocomplete :mfmPreview="true">
							<template #label>{{ i18n.ts.text }}</template>
						</MkTextarea>
						<XEventTarget v-if="!announcement.userId && announcement.title.startsWith('【活动】')" v-model="announcement.eventTarget" :text="announcement.text" :existing="announcement.forExistingUsers" :ends="announcement.autoArchiveAt"/>
						<MkA v-if="announcement.id && announcement.eventTarget?.startsWith('album:')" class="_link" :to="'/announcements/' + announcement.id">{{ i18n.ts._communityEvent.review }}</MkA>
						<MkInput v-model="announcement.imageUrl" type="url">
							<template #label>{{ i18n.ts.imageUrl }}</template>
						</MkInput>
						<MkInput v-model="announcement.autoArchiveAt" type="datetime-local">
							<template #label>{{ i18n.ts._announcement.autoArchiveAt }}</template>
							<template #caption>{{ i18n.ts._announcement.autoArchiveAtDescription }}</template>
						</MkInput>
						<h3 :class="$style.section">{{ i18n.ts.advancedSettings }}</h3>
						<MkRadios
							v-model="announcement.icon"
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
							v-model="announcement.display"
							:options="[
								{ value: 'normal', label: i18n.ts.normal },
								{ value: 'banner', label: i18n.ts.banner },
								{ value: 'dialog', label: i18n.ts.dialog },
							]"
						>
							<template #label>{{ i18n.ts.display }}</template>
						</MkRadios>
						<MkInfo v-if="announcement.display === 'dialog'" warn>{{ i18n.ts._announcement.dialogAnnouncementUxWarn }}</MkInfo>
						<MkSwitch v-model="announcement.forExistingUsers" :helpText="i18n.ts._announcement.forExistingUsersDescription">
							{{ i18n.ts._announcement.forExistingUsers }}
						</MkSwitch>
						<MkSwitch v-model="announcement.silence" :helpText="i18n.ts._announcement.silenceDescription">
							{{ i18n.ts._announcement.silence }}
						</MkSwitch>
						<MkSwitch v-model="announcement.needConfirmationToRead" :helpText="i18n.ts._announcement.needConfirmationToReadDescription">
							{{ i18n.ts._announcement.needConfirmationToRead }}
						</MkSwitch>
						<p v-if="announcement.reads">{{ i18n.tsx.nUsersRead({ n: announcement.reads }) }}</p>
					</div>
				</MkFolder>
				<MkLoading v-if="loadingMore"/>
				<MkError v-else-if="failed" @retry="refresh(hasMore)"/>
				<MkResult v-else-if="!announcements.length" type="empty" :text="i18n.ts.nothing"/>
				<MkButton v-else-if="hasMore" rounded full @click="refresh(true)">
					<i class="ti ti-reload"></i>{{ i18n.ts.more }}
				</MkButton>
			</template>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { ref, shallowRef, computed } from 'vue';
import * as Misskey from 'misskey-js';
import type { ApiWithDialogCustomErrors } from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkRadios from '@/components/MkRadios.vue';
import MkInfo from '@/components/MkInfo.vue';
import { instance } from '@/instance.js';
import { starterCategories } from '@/utility/interest-directory.js';
import { seasonCategories } from '@/utility/community-growth.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import MkFolder from '@/components/MkFolder.vue';
import MkPagination from '@/components/MkPagination.vue';
import { Paginator } from '@/utility/paginator.js';
import { iAmAdmin, iAmModerator } from '@/i.js';
import XEventTarget from './event-target.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import { genId } from '@/utility/id.js';
import { useMkSelect } from '@/composables/use-mkselect.js';
import { formatDateTimeString } from '@/utility/format-time-string.js';

const statuses = ['active', 'archived'] as const;
const announcementsStatus = ref<typeof statuses[number]>('active');
const recipient = shallowRef<Misskey.entities.UserLite>();
const recipientStatus = ref<typeof statuses[number]>('active');
const activeStatus = computed(() => recipient.value ? recipientStatus.value : announcementsStatus.value);
const recipientList = computed(() => recipient.value && new Paginator('admin/announcements/list', {
	params: { userId: recipient.value.id, status: recipientStatus.value },
}));
const recipientItems = computed(() => recipientList.value?.items.value.filter(item => item.userId === recipient.value?.id) ?? []);
const saving = ref(false);
const failed = ref(false);
const cursor = ref<string>();
const hasMore = computed(() => cursor.value != null);

const categories = (instance.interestCategories ?? starterCategories()).filter(row => !row.hidden);
const { model: category, def: categoryItems } = useMkSelect({
	items: [{ label: i18n.ts._communityLayout.eventLabel, value: '' }, ...categories.map(row => ({ label: row.name, value: row.name }))],
	initialValue: '' as string,
});

const loading = ref(true);
const loadingMore = ref(false);

const announcementErrors: ApiWithDialogCustomErrors = {
	'2989e0fa-ca07-4633-91b1-a997e00d1d13': { title: i18n.ts._communityGrowth.target, text: i18n.ts._communityGrowth.invalid },
	'896abaf2-edb6-4117-9dfa-e11260c7e01f': { title: i18n.ts._communityGrowth.target, text: i18n.ts._communityGrowth.invalid },
	'2a892bd5-487d-46a2-a5fe-3d85ad51defe': {
		title: i18n.ts._announcement.autoArchiveAt,
		text: i18n.ts._announcement.autoArchiveAtMustBeInFuture,
	},
};

type EditableAnnouncement = Omit<Misskey.entities.AdminAnnouncementsListResponse[number], 'id' | 'createdAt' | 'updatedAt' | 'reads' | 'isActive' | 'autoArchiveAt'> & {
	id: string | null;
	_id?: string;
	isActive?: Misskey.entities.AdminAnnouncementsListResponse[number]['isActive'];
	reads?: Misskey.entities.AdminAnnouncementsListResponse[number]['reads'];
	autoArchiveAt: string;
	originalAutoArchiveAt: Misskey.entities.AdminAnnouncementsListResponse[number]['autoArchiveAt'];
};

const announcements = ref<EditableAnnouncement[]>([]);

function toEditableAnnouncement(announcement: Misskey.entities.AdminAnnouncementsListResponse[number]): EditableAnnouncement {
	return {
		...announcement,
		autoArchiveAt: announcement.autoArchiveAt ? formatDateTimeString(new Date(announcement.autoArchiveAt), 'yyyy-MM-ddTHH:mm') : '',
		originalAutoArchiveAt: announcement.autoArchiveAt,
	};
}

function toAutoArchiveAt(value: string, originalValue: Misskey.entities.AdminAnnouncementsListResponse[number]['autoArchiveAt']): number | null {
	if (originalValue != null && value === formatDateTimeString(new Date(originalValue), 'yyyy-MM-ddTHH:mm')) {
		return new Date(originalValue).getTime();
	}

	return value === '' ? null : new Date(value).getTime();
}

const snapshots = new WeakMap<EditableAnnouncement, string>();

function remember(item: EditableAnnouncement) {
	snapshots.set(item, JSON.stringify(item));
}

async function confirmDiscard() {
	return !(await os.confirm({ type: 'warning', text: i18n.ts._imageEffector.discardChangesConfirm, okText: i18n.ts.discard })).canceled;
}

async function discard(item: EditableAnnouncement) {
	if (await confirmDiscard()) announcements.value = announcements.value.filter(row => row !== item);
}

async function switchList(status: typeof statuses[number]) {
	if (recipient.value) {
		recipientStatus.value = status;
		return;
	}
	if (announcementsStatus.value === status) return;
	if (announcements.value.some(item => snapshots.get(item) !== JSON.stringify(item)) && !await confirmDiscard()) return;
	announcements.value = [];
	announcementsStatus.value = status;
	await refresh();
}

async function chooseRecipient() {
	if (!iAmModerator || saving.value) return;
	const user = await os.selectUser({ localOnly: true });
	if (!user.id || user.host != null || user.username.includes('.') || (!iAmAdmin && user.isStaff)) {
		await os.alert({ type: 'warning', text: i18n.ts.operationForbidden });
		return;
	}
	recipientStatus.value = 'active';
	if (recipient.value?.id !== user.id) recipient.value = user;
}

async function editUserAnnouncement(announcement?: Misskey.entities.AdminAnnouncementsListResponse[number]) {
	const user = recipient.value;
	const list = recipientList.value;
	if (!iAmModerator || !user || !list || (announcement && announcement.userId !== user.id)) return;
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkUserAnnouncementEditDialog.vue').then(x => x.default), {
		user,
		announcement,
	}, {
		done: () => {
			if (list === recipientList.value) void list.reload();
		},
		closed: () => dispose(),
	});
}

function add(prefix = '') {
	announcements.value.unshift({
		_id: genId(),
		id: null,
		title: prefix || i18n.ts._communityPanel.announcement,
		text: '',
		eventTarget: null,
		imageUrl: null,
		icon: 'info',
		display: 'normal',
		forExistingUsers: false,
		silence: !!prefix,
		needConfirmationToRead: false,
		autoArchiveAt: '',
		originalAutoArchiveAt: null,
		userId: null,
	});
}

function manage(item: EditableAnnouncement, ev: MouseEvent) {
	os.popupMenu([
		!item.userId && item.title.startsWith('【活动】') ? {
			icon: 'ti ti-copy', text: i18n.ts._communityEvent.copyEvent,
			action: async () => {
				if (announcementsStatus.value === 'archived') {
					await switchList('active');
					if (announcementsStatus.value === 'archived') return;
				}
				add(item.title);
				Object.assign(announcements.value[0], { title: item.title, text: item.text, imageUrl: item.imageUrl, eventTarget: item.eventTarget, forExistingUsers: item.forExistingUsers });
			},
		} : null,
		item.isActive
			? { icon: 'ti ti-archive', text: i18n.ts.archive, action: () => archive(item) }
			: { icon: 'ti ti-restore', text: i18n.ts.unarchive, action: () => unarchive(item) },
		{ icon: 'ti ti-trash', text: i18n.ts.delete, danger: true, action: () => del(item) },
	], ev.currentTarget as HTMLElement);
}

async function del(announcement: (typeof announcements)['value'][number]) {
	if (announcement.id == null) return;
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.delete,
		text: i18n.tsx.deleteAreYouSure({ x: announcement.title }),
	});
	if (canceled) return;
	await os.apiWithDialog('admin/announcements/delete', { id: announcement.id });
	announcements.value = announcements.value.filter(x => x !== announcement);
}

async function archive(announcement: (typeof announcements)['value'][number]) {
	if (announcement.id == null) return;
	const { canceled } = await os.confirm({ type: 'warning', title: i18n.ts._announcement.end, text: announcement.title, plainText: true, okText: i18n.ts.archive });
	if (canceled) return;
	await os.apiWithDialog('admin/announcements/update', { id: announcement.id, isActive: false });
	announcements.value = announcements.value.filter(row => row !== announcement);
}

async function unarchive(announcement: (typeof announcements)['value'][number]) {
	if (announcement.id == null) return;
	const ends = announcement.originalAutoArchiveAt;
	await os.apiWithDialog('admin/announcements/update', {
		id: announcement.id,
		isActive: true,
		autoArchiveAt: ends && Date.parse(ends) <= Date.now() ? null : undefined,
	}, undefined, announcementErrors);
	announcements.value = announcements.value.filter(row => row !== announcement);
}

async function save(announcement: EditableAnnouncement) {
	if (saving.value) return;
	saving.value = true;
	try {
		await persist(announcement);
	} finally {
		saving.value = false;
	}
}

async function persist(announcement: EditableAnnouncement) {
	if (!announcement.title.startsWith('【活动】')) announcement.eventTarget = null;
	if (announcement.eventTarget === '') {
		await os.alert({ type: 'warning', text: i18n.ts._communityGrowth.invalid });
		return;
	}
	if (/^【活动】(?:【[^】]+】)?$/.test(announcement.title.trim()) || seasonCategories.some(kind => announcement.title.trim() === kind.prefix)) {
		await os.alert({ type: 'warning', text: i18n.ts._communitySeason.hint });
		return;
	}
	const { _id, id, isActive, reads, autoArchiveAt, originalAutoArchiveAt, ...data } = announcement; // APIに不要な項目を消す
	const autoArchiveAtMs = toAutoArchiveAt(autoArchiveAt, originalAutoArchiveAt);
	if (id == null || (isActive && announcement.eventTarget != null)) {
		if (autoArchiveAtMs != null && (Number.isNaN(autoArchiveAtMs) || autoArchiveAtMs <= Date.now())) {
			await os.alert({
				type: 'error',
				title: i18n.ts._announcement.autoArchiveAt,
				text: i18n.ts._announcement.autoArchiveAtMustBeInFuture,
			});
			return;
		}
	}
	if (id == null) {
		const created = await os.apiWithDialog('admin/announcements/create', {
			...data,
			autoArchiveAt: autoArchiveAtMs,
		}, undefined, announcementErrors);
		announcement.id = created.id;
		announcement.isActive = true;
	} else {
		await os.apiWithDialog('admin/announcements/update', {
			...data,
			id,
			isActive,
			autoArchiveAt: autoArchiveAtMs,
		}, undefined, announcementErrors);
	}
	announcement.originalAutoArchiveAt = autoArchiveAtMs == null ? null : new Date(autoArchiveAtMs).toISOString();
	remember(announcement);
}

async function refresh(append = false) {
	if (append) {
		loadingMore.value = true;
	} else {
		loading.value = true;
		announcements.value = announcements.value.filter(row => row.id == null);
		cursor.value = undefined;
	}
	failed.value = false;
	try {
		const rows = await misskeyApi('admin/announcements/list', {
			status: announcementsStatus.value,
			limit: 11,
			untilId: cursor.value,
		});
		const start = announcements.value.length;
		announcements.value.push(...rows.slice(0, 10).map(toEditableAnnouncement));
		announcements.value.slice(start).forEach(remember);
		cursor.value = rows.length > 10 ? rows[9].id : undefined;
	} catch {
		failed.value = true;
	} finally {
		loading.value = loadingMore.value = false;
	}
}

void refresh();

const headerActions = computed(() => [{
	asFullButton: true,
	icon: 'ti ti-plus',
	text: i18n.ts.add,
	handler: () => recipient.value ? editUserAnnouncement() : add(),
	disabled: (!recipient.value && loading.value) || activeStatus.value === 'archived',
}]);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts.announcements,
	icon: 'ti ti-speakerphone',
}));
</script>

<style lang="scss" module>
.tabs {
	display: flex;
	gap: 4px;
	padding: 6px;
	button {
		flex: 1;
		min-height: 44px;
		border-radius: 22px;
		&[aria-pressed=true] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); font-weight: 600; }
		&.choose {
			border-radius: 0;
			border-inline-start: 1px solid var(--MI_THEME-divider);
			color: var(--MI_THEME-accent);
		}
	}
}

.recipient {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	width: 100%;
	box-sizing: border-box;
	padding: 14px 16px;
	text-align: start;

	> div {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	small {
		display: block;
		margin-top: 4px;
		color: var(--MI_THEME-fgTransparentWeak);
	}
}

.section {
	border-top: 1px solid var(--MI_THEME-divider);
	margin: 4px 0 0;
	padding-top: 16px;
	font-size: 15px;
}

.announcementText {
	display: block;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.autoArchiveAt {
	display: block;
	white-space: normal;
	overflow-wrap: anywhere;
	font-size: 12px;
	margin-top: 3px;
}

.actions {
	display: flex;
	gap: 10px;
	max-width: 440px;
	@media (max-width: 767px) { padding-bottom: 12px; }
	> :first-child { flex: 1; }
	> :last-child:not(:first-child) { flex: none; }
}
</style>
