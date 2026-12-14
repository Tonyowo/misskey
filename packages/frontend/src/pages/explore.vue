<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :actions="headerActions" :tabs="headerTabs" :swipable="true">
	<XFeatured v-if="tab === 'featured'"/>
	<XTopics v-else-if="tab === 'topics' || tab === 'subscriptions'" :subscriptions="tab === 'subscriptions'" @browse="tab = 'topics'"/>
	<XEvents v-else-if="tab === 'events'"/>
	<XUsers v-else-if="tab === 'users'"/>
	<XRoles v-else-if="tab === 'roles'"/>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent } from 'vue';
import XFeatured from './explore.featured.vue';
import XTopics from './explore.topics.vue';
import XUsers from './explore.users.vue';
import XRoles from './explore.roles.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { $i } from '@/i.js';

const XEvents = defineAsyncComponent(() => import('./explore.events.vue'));
const props = defineProps<{ initialTab?: string }>();
const router = useRouter();
const headerActions = computed(() => [{
	icon: 'ti ti-search',
	text: i18n.ts.search,
	handler: () => router.push('/search'),
}]);

const headerTabs = computed(() => [
	{ key: 'featured', title: i18n.ts._community.picks },
	{ key: 'events', title: i18n.ts._communityGrowth.events },
	{ key: 'topics', title: i18n.ts._community.topic },
	...($i ? [{ key: 'subscriptions', title: i18n.ts._community.subscriptions }] : []),
	{ key: 'users', title: i18n.ts._community.explorePeople },
	{ key: 'roles', title: i18n.ts.roles },
]);

const tab = computed({
	get: () => headerTabs.value.find(t => t.key === props.initialTab)?.key ?? 'featured',
	set: (value: string) => {
		if (router.currentRoute.value.path === '/explore') {
			router.replace('/explore', { hash: value === 'featured' ? undefined : value });
		}
	},
});

definePage(() => ({
	title: i18n.ts._community.discover,
	icon: 'ti ti-compass',
}));
</script>
