<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.tabs">
	<button v-for="item in tabs" :key="item.key" class="_button" :aria-pressed="current === item.key" @click="current !== item.key && router.replaceByPath(item.to)">
		{{ item.title }}
		<small v-if="current !== 'requests' && item.count != null">{{ item.count }}</small>
		<i v-if="current !== 'requests' && item.key === 'requests' && $i?.hasPendingReceivedFollowRequest" class="ti ti-point-filled" :aria-label="i18n.ts.followRequests"></i>
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { entities } from 'misskey-js';
import { userPage } from '@@/js/user.js';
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
		{ key: 'following', count: user.followingCount, title: i18n.ts._communityProfile.following, to: following, visible: isFollowingVisibleForMe(user) },
		{ key: 'followers', count: user.followersCount, title: i18n.ts._communityProfile.followers, to: userPage(user, 'followers'), visible: isFollowersVisibleForMe(user) },
		{ key: 'mutual', title: labels.mutual, to: following + '#mutual', visible: user.id === $i?.id },
		{ key: 'requests', title: labels.requests, to: '/my/follow-requests', visible: user.id === $i?.id },
	].filter(item => item.visible);
});
</script>

<style lang="scss" module>
.tabs {
	display: flex;
	flex-wrap: wrap;
	border-bottom: 1px solid var(--MI_THEME-divider);
	margin-bottom: 12px;

	button {
		flex: 1 0 auto;
		min-height: 44px;
		padding-inline: 6px;
		position: relative;
		white-space: nowrap;

		&:hover, &[aria-pressed=true] { color: var(--MI_THEME-accent); }
		&[aria-pressed=true] {
			font-weight: 600;

			&::after {
				content: '';
				position: absolute;
				inset: auto 0 0;
				margin: auto;
				width: 2em;
				height: 3px;
				background: currentColor;
				border-radius: 3px;
			}
		}
	}

	small { font-variant-numeric: tabular-nums; }
	i { color: var(--MI_THEME-accent); }
}
</style>
