<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<nav v-if="owner" :class="$style.shortcuts" :aria-label="i18n.ts._community.manageContent">
	<MkA to="/my/favorites"><i class="ti ti-bookmark" aria-hidden="true"></i>{{ i18n.ts._communityProfile.saved }}</MkA>
	<MkA to="/my/activity?tab=history"><i class="ti ti-history" aria-hidden="true"></i>{{ i18n.ts._communitySearch.history }}</MkA>
	<MkA to="/my/drafts"><i class="ti ti-file-pencil" aria-hidden="true"></i>{{ i18n.ts._communityProfile.drafts }}</MkA>
</nav>
</template>

<script lang="ts" setup>
import type { entities } from 'misskey-js';
import { computed, watch } from 'vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { updateCurrentAccount } from '@/accounts.js';

const props = defineProps<{ user: entities.UserDetailed }>();
const owner = computed(() => !!$i && props.user.id === $i.id);

// Reuse the profile response instead of fetching a second copy for cached counts.
watch(() => props.user, () => {
	if (!$i || !owner.value) return;
	const { notesCount, followersCount, followingCount } = props.user;
	if ($i.notesCount !== notesCount || $i.followersCount !== followersCount || $i.followingCount !== followingCount) {
		updateCurrentAccount({ notesCount, followersCount, followingCount });
	}
}, { immediate: true });
</script>

<style lang="scss" module>
.shortcuts {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	margin-inline: 16px;
	border-top: 1px solid var(--MI_THEME-divider);
	padding-block: 6px;

	a {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 7px;
		min-height: 46px;
		border-radius: 12px;
		font-size: .94rem;
		overflow-wrap: anywhere;
		&:hover, &:focus-visible {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			text-decoration: none;
		}
	}

	i { color: var(--MI_THEME-accent); font-size: 19px; }

	@container (max-width: 420px) {
		a { flex-direction: column; gap: 4px; min-height: 56px; font-size: .9rem; }
	}
}
</style>
