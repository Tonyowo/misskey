<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[feed.feed, $style.honors]">
	<header :class="$style.heading">
		<strong>{{ i18n.ts.achievements }}</strong>
		<MkA v-if="$i?.id === user.id" to="/my/achievements" class="_link">{{ i18n.ts._honors.manage }}</MkA>
	</header>
	<MkAchievements :user="user" :withLocked="false" :withDescription="true" :records="publicRecords"/>
</div>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onMounted, onUnmounted } from 'vue';
import * as Misskey from 'misskey-js';
import MkAchievements from '@/components/MkAchievements.vue';
import { claimAchievement } from '@/utility/achievements.js';
import feed from '../community-feed.module.scss';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';

const props = defineProps<{
	user: Misskey.entities.User;
}>();

const publicRecords = computed(() => $i && props.user.id === $i.id
	? $i.achievements.filter(item => !$i?.honorSettings?.hidden.includes(item.name))
	: undefined);

let timer: number | null;

function viewAchievements3min() {
	if ($i && (props.user.id === $i.id)) {
		claimAchievement('viewAchievements3min');
	}
}

onMounted(() => {
	if (timer == null) timer = window.setTimeout(viewAchievements3min, 1000 * 60 * 3);
});

onUnmounted(() => {
	if (timer != null) {
		window.clearTimeout(timer);
		timer = null;
	}
});

onActivated(() => {
	if (timer == null) timer = window.setTimeout(viewAchievements3min, 1000 * 60 * 3);
});

onDeactivated(() => {
	if (timer != null) {
		window.clearTimeout(timer);
		timer = null;
	}
});
</script>

<style lang="scss" module>

.honors {
	width: 100%;
}

.heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding-inline: 12px;
	a { display: inline-flex; align-items: center; min-height: 42px; }
}
</style>
