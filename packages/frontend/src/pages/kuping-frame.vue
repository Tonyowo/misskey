<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader tab="kuping" :tabs="showDiscovery ? discoveryTabs : []" @update:tab="navigate">
	<template #header>
		<MkPageHeader v-if="showDiscovery" reserveActions tab="kuping" :tabs="prefer.s.showPageTabBarBottom ? [] : discoveryTabs" communityHome canOmitTitle displayMyAvatar :actions="[{ icon: searchOpen ? 'ti ti-x' : 'ti ti-search', text: current === 'discover' ? i18n.ts._communityGuide.findWork : i18n.ts.search, handler: search }]" @update:tab="navigate"/>
		<XNav v-if="current" :current="current"><slot name="tools"/></XNav>
		<slot name="header"/>
	</template>
	<slot/>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, inject, ref } from 'vue';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { useRouter } from '@/router.js';
import MkPageHeader from '@/components/global/MkPageHeader.vue';
import XNav from './kuping-nav.vue';

const props = defineProps<{ current?: 'discover' | 'library' | 'calendar'; searchOpen?: boolean }>();
const emit = defineEmits<{ search: [] }>();
const router = useRouter();
const openSearch = inject('openCommunitySearch', () => router.push('/search'));
const mobile = inject('communityMobileLayout', ref(false));
const showDiscovery = computed(() => mobile.value && !!props.current);
const discoveryTabs = [
	{ key: 'hot', title: i18n.ts._community.recommended },
	{ key: 'topics', title: i18n.ts._community.topic },
	{ key: 'kuping', title: i18n.ts._kuping.name },
];

function navigate(tab?: string) {
	if (tab && tab !== 'kuping') router.push('/explore', { hash: tab });
}

function search() {
	if (props.current === 'discover') emit('search');
	else openSearch();
}
</script>
