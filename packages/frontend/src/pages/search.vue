<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-if="!ignoreNotesSearchAvailable && policyState !== 'ready'">
	<MkLoading v-if="policyState === 'pending'"/>
	<MkError v-else @retry="retryPolicies"/>
</PageWithHeader>
<XCommunity v-else-if="!advanced" :initialQuery="term" @advanced="openAdvanced"/>
<PageWithHeader v-else v-model:tab="tab" :actions="headerActions" :tabs="headerTabs" :canOmitTitle="true" :swipable="true">
	<XTopics v-if="tab === 'topic'" :initialQuery="term" :subscriptions="false"/>
	<div v-else-if="tab === 'note'" class="_spacer" style="--MI_SPACER-w: 800px;">
		<div v-if="notesSearchAvailable || ignoreNotesSearchAvailable">
			<XNote v-bind="props" v-model:query="term"/>
		</div>
		<div v-else>
			<MkInfo warn>{{ i18n.ts.notesSearchNotAvailable }}</MkInfo>
		</div>
	</div>

	<div v-else-if="tab === 'user'" class="_spacer" style="--MI_SPACER-w: 800px;">
		<div v-if="usersSearchAvailable">
			<XUser v-bind="props" v-model:query="term"/>
		</div>
		<div v-else>
			<MkInfo warn>{{ i18n.ts.usersSearchNotAvailable }}</MkInfo>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, ref } from 'vue';
import { $i } from '@/i.js';
import { accountRefreshState, refreshCurrentAccount } from '@/accounts.js';
import { fetchInstance, instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { notesSearchAvailable, usersSearchAvailable } from '@/utility/check-permissions.js';
import MkInfo from '@/components/MkInfo.vue';

const props = withDefaults(defineProps<{
	query?: string,
	userId?: string,
	username?: string,
	host?: string | null,
	type?: 'note' | 'user',
	origin?: 'combined' | 'local' | 'remote',
	// For storybook only
	ignoreNotesSearchAvailable?: boolean,
}>(), {
	query: '',
	userId: undefined,
	username: undefined,
	host: undefined,
	type: 'note',
	origin: 'combined',
	ignoreNotesSearchAvailable: false,
});

// Finish the boot-time /i request before restoring a query from history.
// Guest permissions come from the instance, whose cached copy can be an hour old.
const policyState = $i ? accountRefreshState : ref<'pending' | 'ready' | 'failed'>('pending');

async function retryPolicies() {
	if ($i) return refreshCurrentAccount();
	policyState.value = 'pending';
	try {
		await fetchInstance(true, AbortSignal.timeout?.(15000));
		policyState.value = 'ready';
	} catch {
		policyState.value = 'failed';
	}
}

if (!$i && !props.ignoreNotesSearchAvailable) void retryPolicies();

const XCommunity = defineAsyncComponent(() => import('./search.community.vue'));
const term = ref(props.query);
const advanced = ref(!!((props.query && (instance.federation !== 'none' || !notesSearchAvailable.value)) || props.username || props.userId || props.host || props.type === 'user' || props.origin !== 'combined' || props.ignoreNotesSearchAvailable));

function openAdvanced(query: string) {
	term.value = query;
	tab.value = notesSearchAvailable.value ? 'note' : usersSearchAvailable.value ? 'user' : 'topic';
	advanced.value = true;
}

const XNote = defineAsyncComponent(() => import('./search.note.vue'));
const XUser = defineAsyncComponent(() => import('./search.user.vue'));

const XTopics = defineAsyncComponent(() => import('./explore.topics.vue'));

// Keep explicit post queries on their own tab, even when a policy prevents search.
const tab = ref<'note' | 'user' | 'topic'>(props.type === 'user' ? 'user'
	: notesSearchAvailable.value || props.ignoreNotesSearchAvailable || props.query || props.userId || props.username ? 'note'
		: usersSearchAvailable.value ? 'user' : 'topic');

const headerActions = computed(() => [{
	icon: 'ti ti-search',
	text: i18n.ts._communitySearch.all,
	handler: () => { advanced.value = false; },
}]);

const headerTabs = computed(() => [{
	key: 'note',
	title: i18n.ts.notes,
	icon: 'ti ti-pencil',
}, {
	key: 'user',
	title: i18n.ts.users,
	icon: 'ti ti-users',
}, {
	key: 'topic',
	title: i18n.ts._community.topic,
	icon: 'ti ti-hash',
}]);

definePage(() => ({
	title: i18n.ts.search,
	icon: 'ti ti-search',
}));
</script>
