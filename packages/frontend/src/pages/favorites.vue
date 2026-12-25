<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<XActivity initialTab="saved" :art="section === 'art'"/>
</template>

<script lang="ts" setup>
import XActivity from './my-activity.vue';

defineProps<{ section?: string }>();
</script>
