<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div :class="tools.page">
		<strong>{{ i18n.ts._communityTools.grouped }}</strong>
		<MkA v-for="list in items" :key="list.id" :class="ui.row" :to="`/timeline/list/${list.id}`">
			<i class="ti ti-users" aria-hidden="true"></i>
			<span>{{ list.name }} <small class="_caption">{{ i18n.tsx.nUsers({ n: `${list.userIds?.length ?? 0}/${$i.policies.userEachUserListsLimit}` }) }} · {{ list.isPublic ? i18n.ts.public : i18n.ts.private }}</small></span>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<button type="button" class="_button" :class="ui.row" @click="create"><i class="ti ti-plus" aria-hidden="true"></i><span>{{ i18n.ts.createList }}</span></button>
		<MkTip v-if="!items.length" k="userLists">{{ i18n.ts._userLists.tip }}</MkTip>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import tools from '../tools.module.scss';
import { onActivated, computed } from 'vue';
import * as os from '@/os.js';
import ui from '@/pages/settings/account.module.scss';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { userListsCache } from '@/cache.js';
import { ensureSignin } from '@/i.js';

const $i = ensureSignin();

const items = computed(() => userListsCache.value.value ?? []);

function _fetch_() {
	userListsCache.fetch();
}

_fetch_();

async function create() {
	const { canceled, result: name } = await os.inputText({
		title: i18n.ts.enterListName,
	});
	if (canceled || name == null) return;
	await os.apiWithDialog('users/lists/create', { name: name });
	userListsCache.delete();
	_fetch_();
}

const headerActions = computed(() => [{
	asFullButton: true,
	icon: 'ti ti-refresh',
	text: i18n.ts.reload,
	handler: () => {
		userListsCache.delete();
		_fetch_();
	},
}]);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts._communityTools.lists,
	icon: 'ti ti-list',
}));

onActivated(() => {
	_fetch_();
});
</script>
