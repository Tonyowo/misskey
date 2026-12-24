<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.row" :data-scroll-anchor="user.id">
	<MkA v-user-preview="user.id" :class="$style.person" :to="userPage(user)">
		<MkAvatar :link="false" :user="user" :class="$style.avatar"/>
		<span :class="$style.identity">
			<strong class="_nowrap"><MkUserName :user="user"/></strong>
			<small dir="ltr">@{{ user.username }}<template v-if="user.host"><wbr/>@{{ user.host }}</template></small>
		</span>
	</MkA>
	<slot/>
</div>
</template>

<script lang="ts" setup>
import type { entities } from 'misskey-js';
import { userPage } from '@@/js/user.js';

defineProps<{ user: entities.UserLite }>();
</script>

<style lang="scss" module>
.row, .person {
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 74px;
}

.row {
	gap: 6px;
	padding-block: 4px;
	&:not(:last-child) { border-bottom: 1px solid var(--MI_THEME-divider); }
}

@media (max-width: 480px) {
	.person { gap: 8px; }
	.row { gap: 2px; }
	.row .identity small { font-size: .86rem; text-wrap: balance; }
}

.person {
	flex: 1;
	min-width: 0;

	&:hover { text-decoration: none; color: var(--MI_THEME-accent); }
}

.avatar { width: 44px; height: 44px; flex-shrink: 0; }
.identity {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	min-width: 0;
	gap: 6px;

	strong { font-weight: 600; }
	small { overflow-wrap: anywhere; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: .93rem; }
}
</style>
