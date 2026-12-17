<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div :class="tools.page">
		<MkA v-for="antenna in antennas" :key="antenna.id" :class="ui.row" :to="`/timeline/antenna/${antenna.id}`">
			<i class="ti ti-antenna" aria-hidden="true"></i>
			<span>{{ antenna.name }}<small v-if="antenna.keywords.length" class="_caption _nowrap" style="display: block;">{{ antenna.keywords.map(group => group.join(' ')).join(' · ') }}</small></span>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<MkA to="/my/antennas/create" :class="ui.row"><i class="ti ti-plus" aria-hidden="true"></i><span>{{ i18n.ts._communityTools.addSubscription }}</span></MkA>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import tools from '../tools.module.scss';
import { onActivated, computed } from 'vue';
import ui from '@/pages/settings/account.module.scss';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { antennasCache } from '@/cache.js';

const antennas = computed(() => antennasCache.value.value ?? []);

function _fetch_() {
	antennasCache.fetch();
}

_fetch_();

const headerActions = computed(() => [{
	asFullButton: true,
	icon: 'ti ti-refresh',
	text: i18n.ts.reload,
	handler: () => {
		antennasCache.delete();
		_fetch_();
	},
}]);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts._communityTools.antennas,
	icon: 'ti ti-antenna',
}));

onActivated(() => {
	antennasCache.fetch();
});
</script>
