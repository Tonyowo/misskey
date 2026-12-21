<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkSigninDialog initialPage="signup" @registered="emit('done', $event)" @cancelled="emit('cancelled')" @closed="emit('closed')"/>
</template>

<script lang="ts" setup>
import type * as Misskey from 'misskey-js';
import MkSigninDialog from '@/components/MkSigninDialog.vue';

const emit = defineEmits<{
	(ev: 'done', res: Misskey.entities.SignupResponse): void;
	(ev: 'cancelled'): void;
	(ev: 'closed'): void;
}>();
</script>
