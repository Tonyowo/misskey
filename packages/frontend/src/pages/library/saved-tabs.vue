<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<nav :class="$style.tabs" :aria-label="i18n.ts._communityProfile.saved">
	<MkA
		v-for="item in links" :key="item.to" :to="item.to"
		:aria-current="active === item.key ? 'page' : undefined"
		@click.capture.exact.prevent="active !== item.key && router.replaceByPath(item.to)"
	>{{ item.label }}</MkA>
</nav>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';

defineProps<{ active: 'posts' | 'art' | 'folders' }>();
const router = useRouter();
const links = [
	{ key: 'posts', to: '/my/favorites', label: i18n.ts._communityLibrary.posts },
	{ key: 'art', to: '/my/favorites?tab=art', label: i18n.ts._communityLibrary.artwork },
	{ key: 'folders', to: '/my/clips', label: i18n.ts._community.collections },
];
</script>

<style lang="scss" module>
.tabs {
	display: flex;
	margin-top: -12px;
	justify-content: space-between;
	gap: 6px;
	overflow-x: auto;
	scrollbar-width: none;
	border-bottom: 1px solid var(--MI_THEME-divider);
	a {
		display: grid;
		place-items: center;
		text-decoration: none;
		flex: 1 0 auto;
		min-height: 46px;
		min-width: 44px;
		position: relative;
		&[aria-current] {
			color: var(--MI_THEME-accent);
			font-weight: 600;
			&::after {
				content: '';
				position: absolute;
				bottom: 0;
				left: 50%;
				transform: translateX(-50%);
				width: 32px;
				height: 3px;
				background: var(--MI_THEME-brand, var(--MI_THEME-accent));
				border-radius: 8px;
			}
		}
	}
}
</style>
