<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<span v-if="user.host == null && (user.isStaff || user.verification)" :class="[$style.verified, { [$style.nowrap]: nowrap }]">
	<Mfm :text="user.name ?? user.username" :author="user" :plain="true" :nowrap="nowrap" :emojiUrls="user.emojis"/>
	<MkVerification v-if="user.isStaff" kind="official" :description="i18n.ts._team.title"/>
	<MkVerification v-else-if="user.verification" :kind="user.verification.kind" :description="user.verification.description"/>
</span>
<Mfm v-else :text="user.name ?? user.username" :author="user" :plain="true" :nowrap="nowrap" :emojiUrls="user.emojis"/>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import MkVerification from '@/components/MkVerification.vue';
import * as Misskey from 'misskey-js';

const props = withDefaults(defineProps<{
	user: Misskey.entities.User;
	nowrap?: boolean;
}>(), {
	nowrap: true,
});
</script>

<style lang="scss" module>
.verified {
	display: inline-flex;
	align-items: center;
	max-width: 100%;
	gap: .18em;
	vertical-align: bottom;
	&.nowrap > :first-child {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
}
</style>
