<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div :class="tools.page">
		<div v-if="list" class="_gaps_m" :class="$style.editor">
			<MkInput v-model="name">
				<template #label>{{ i18n.ts._communityPanel.listName }}</template>
			</MkInput>
			<MkSwitch v-model="isPublic">{{ i18n.ts._communityPanel.publicList }}</MkSwitch>
			<MkButton v-if="name !== list.name || isPublic !== list.isPublic" rounded primary full :disabled="!name.trim()" @click="updateSettings">{{ i18n.ts.save }}</MkButton>
			<div :class="$style.heading">
				<strong>{{ i18n.ts.members }}</strong>
				<small>{{ i18n.tsx.nUsers({ n: `${list.userIds?.length ?? 0}/${$i.policies['userEachUserListsLimit']}` }) }}</small>
				<button type="button" class="_button" @click="addUser()">{{ i18n.ts.addUser }}</button>
			</div>
			<MkPagination :paginator="membershipsPaginator">
				<template #default="{ items }">
					<div class="_gaps_s">
						<div v-for="item in items" :key="item.id">
							<div :class="$style.userItem">
								<MkA :class="$style.userItemBody" :to="`${userPage(item.user)}`">
									<MkUserCardMini :withChart="false" :user="item.user"/>
								</MkA>
								<button type="button" class="_button" :aria-label="i18n.ts.more" :class="$style.menu" @click="showMembershipMenu(item, $event)"><i class="ti ti-dots"></i></button>
								<button type="button" class="_button" :aria-label="i18n.ts.remove" :class="$style.remove" @click="removeUser(item, $event)"><i class="ti ti-x"></i></button>
							</div>
						</div>
					</div>
				</template>
			</MkPagination>
			<MkButton rounded danger @click="deleteList()">{{ i18n.ts.delete }}</MkButton>
		</div>
		<MkResult v-else-if="failed" type="error">
			<MkButton rounded style="margin: auto;" @click="fetchList">{{ i18n.ts.retry }}</MkButton>
		</MkResult>
		<MkLoading v-else/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import tools from '../tools.module.scss';
import { computed, markRaw, ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { userPage } from '@@/js/user.js';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInput from '@/components/MkInput.vue';
import { userListsCache } from '@/cache.js';
import { ensureSignin } from '@/i.js';
import MkPagination from '@/components/MkPagination.vue';
import { useRouter } from '@/router.js';
import { Paginator } from '@/utility/paginator.js';

const $i = ensureSignin();

const router = useRouter();

const props = defineProps<{
	listId: string;
}>();

const list = ref<Misskey.entities.UserList | null>(null);
const isPublic = ref(false);
const name = ref('');
const membershipsPaginator = markRaw(new Paginator('users/lists/get-memberships', {
	limit: 30,
	computedParams: computed(() => ({
		listId: props.listId,
	})),
}));

const failed = ref(false);

function fetchList() {
	const listId = props.listId;
	list.value = null;
	failed.value = false;
	misskeyApi('users/lists/show', { listId }).then(_list => {
		if (listId !== props.listId) return;
		list.value = _list;
		name.value = list.value.name;
		isPublic.value = list.value.isPublic;
	}, () => {
		if (listId === props.listId) failed.value = true;
	});
}

function addUser() {
	os.selectUser({ includeSelf: true }).then(user => {
		if (!list.value) return;
		const listId = list.value.id;
		os.apiWithDialog('users/lists/push', {
			listId,
			userId: user.id,
		}).then(() => {
			if (list.value?.id === listId && !list.value.userIds?.includes(user.id)) {
				list.value.userIds?.push(user.id);
			}
			membershipsPaginator.reload();
			userListsCache.delete();
		});
	});
}

async function removeUser(item: Misskey.entities.UsersListsGetMembershipsResponse[number], ev: PointerEvent) {
	os.popupMenu([{
		text: i18n.ts.remove,
		icon: 'ti ti-x',
		danger: true,
		action: async () => {
			if (!list.value) return;
			const listId = list.value.id;
			misskeyApi('users/lists/pull', {
				listId,
				userId: item.userId,
			}).then(() => {
				if (list.value?.id === listId) {
					const index = list.value.userIds?.indexOf(item.userId) ?? -1;
					if (index !== -1) list.value.userIds?.splice(index, 1);
				}
				membershipsPaginator.removeItem(item.id);
				userListsCache.delete();
			});
		},
	}], ev.currentTarget ?? ev.target);
}

async function showMembershipMenu(item: Misskey.entities.UsersListsGetMembershipsResponse[number], ev: PointerEvent) {
	const withRepliesRef = ref(item.withReplies);

	os.popupMenu([{
		type: 'switch',
		text: i18n.ts.showRepliesToOthersInTimeline,
		icon: 'ti ti-messages',
		ref: withRepliesRef,
	}], ev.currentTarget ?? ev.target);

	watch(withRepliesRef, withReplies => {
		misskeyApi('users/lists/update-membership', {
			listId: list.value!.id,
			userId: item.userId,
			withReplies,
		}).then(() => {
			membershipsPaginator.updateItem(item.id, (old) => ({
				...old,
				withReplies,
			}));
		});
	});
}

async function deleteList() {
	if (!list.value) return;
	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.delete,
		text: i18n.tsx.removeAreYouSure({ x: list.value.name }),
	});
	if (canceled) return;

	await os.apiWithDialog('users/lists/delete', {
		listId: list.value.id,
	});
	userListsCache.delete();
	router.push('/my/lists');
}

async function updateSettings() {
	if (!list.value) return;
	const current = list.value;
	const updated = await os.apiWithDialog('users/lists/update', {
		listId: list.value.id,
		name: name.value,
		isPublic: isPublic.value,
	});

	userListsCache.delete();

	current.name = updated.name;
	current.isPublic = updated.isPublic;
}

watch(() => props.listId, fetchList, { immediate: true });

const headerActions = computed(() => list.value ? [{
	icon: 'ti ti-timeline',
	text: i18n.ts.timeline,
	handler: () => {
		router.push('/timeline/list/:listId', {
			params: {
				listId: list.value!.id,
			},
		});
	},
}] : []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts.editList,
	icon: 'ti ti-list',
}));
</script>

<style lang="scss" module>
.userItem {
	display: flex;
}

.userItemBody {
	flex: 1;
	min-width: 0;
	margin-right: 8px;

	&:hover {
		text-decoration: none;
	}
}

.editor {
	--MI-formFieldBg: var(--MI_THEME-bg);
	--MI-formHeight: 48px;
	--MI-controlRadius: var(--MI-radius);
}

.heading {
	display: flex;
	align-items: center;
	gap: 8px;
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 10px;
	flex-wrap: wrap;

	button {
		margin-inline-start: auto;
		color: var(--MI_THEME-accent);
		min-height: 44px;
	}
}

.remove, .menu {
	width: 44px;
	height: 44px;
	align-self: center;
}
</style>
