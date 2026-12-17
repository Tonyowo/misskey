<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<XFollowList :acct="acct" type="followers"/>
</template>

<script lang="ts" setup>
import XFollowList from './follow-list.vue';

defineProps<{ acct: string }>();
</script>
