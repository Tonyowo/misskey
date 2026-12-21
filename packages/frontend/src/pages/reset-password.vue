<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<Teleport v-if="active" to="body">
	<div :class="styles.backdrop"><MkGuestBackground/></div>
	<MkForgotPassword :key="token" :token="token" @closed="returnToLogin"/>
</Teleport>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, ref } from 'vue';
import MkForgotPassword from '@/components/MkForgotPassword.vue';
import { $i } from '@/i.js';
import styles from './auth-link.module.scss';
import MkGuestBackground from '@/components/MkGuestBackground.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { mainRouter } from '@/router.js';
import { signin } from '@/utility/please-login.js';

defineProps<{ token?: string }>();

const active = ref(true);
onActivated(() => { active.value = true; });
onDeactivated(() => { active.value = false; });

function returnToLogin() {
	if (!active.value) return;
	mainRouter.replace('/');
	if (!$i) void signin();
}

definePage(() => ({
	title: i18n.ts.resetPassword,
	icon: 'ti ti-lock',
}));
</script>
