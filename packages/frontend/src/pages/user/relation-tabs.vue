<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[frame.tabs, $style.tabs]">
	<button v-for="item in tabs" :key="item.key" class="_button" :aria-pressed="current === item.key" @click="current !== item.key && router.replaceByPath(item.to)">
		{{ item.title }}
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { entities } from 'misskey-js';
import { userPage } from '@@/js/user.js';
import frame from '../library/library.module.scss';
import { useRouter } from '@/router.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { isFollowersVisibleForMe, isFollowingVisibleForMe } from '@/utility/isFfVisibleForMe.js';

const props = defineProps<{ user: entities.UserDetailed; current: 'following' | 'followers' | 'mutual' | 'requests' }>();
const router = useRouter();
const labels = i18n.ts._communityRelations;
const tabs = computed(() => {
	const user = props.user;
	const following = userPage(user, 'following');
	return [
		{ key: 'following', title: i18n.ts._communityProfile.following, to: following, visible: isFollowingVisibleForMe(user) },
		{ key: 'followers', title: i18n.ts._communityProfile.followers, to: userPage(user, 'followers'), visible: isFollowersVisibleForMe(user) },
		{ key: 'mutual', title: labels.mutual, to: following + '#mutual', visible: user.id === $i?.id },
		{ key: 'requests', title: labels.requests, to: '/my/follow-requests', visible: user.id === $i?.id },
	].filter(item => item.visible);
});
</script>

<style lang="scss" module>
.tabs { margin-bottom: 8px; }
</style>
