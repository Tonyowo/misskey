<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<svg aria-hidden="true" width="1.472em" height="1.472em" viewBox="0 0 24 24" :fill="saved ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
	<path v-if="saved == null" d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4ZM10 8a2 2 0 1 1 3 1.73c-.7.4-1 .77-1 1.27m0 2.75v.1"/>
	<path v-else d="M12 3l3 6 6.5 1-4.8 4.7 1.1 6.3-5.8-3-5.8 3 1.1-6.3L2.5 10 9 9Z"/>
</svg>
</template>

<script lang="ts" setup>
defineProps<{ saved: boolean | undefined }>();
</script>
