<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<XInterests :step="people ? 'people' : 'topics'" :searchable="!people" @compose="emit('compose', $event)" @selection="(topic, saving) => emit('selection', topic, saving)"/>
</div>
</template>

<script lang="ts" setup>
import XInterests from '@/pages/explore.interests.vue';

defineProps<{ people?: boolean }>();
const emit = defineEmits<{ compose: [tag?: string]; selection: [topic: string | undefined, saving: boolean] }>();
</script>
