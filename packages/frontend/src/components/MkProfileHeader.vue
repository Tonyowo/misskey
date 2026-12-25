<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="feed.bar">
	<button class="_button" :aria-label="i18n.ts.goBack" @click="goBack"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
	<strong class="_nowrap">{{ title }}</strong>
	<slot/>
</div>
</template>

<script lang="ts" setup>
import { mainRouter, useRouter } from '@/router.js';
import { i18n } from '@/i18n.js';
import feed from '@/pages/community-feed.module.scss';

const props = defineProps<{ title: string; parentPath?: '/settings'; fallback?: '/announcements' | '/channels' | '/explore' | '/my' | '/my/clips' | '/my/favorites' | '/works' }>();
const router = useRouter();

function goBack() {
	if (props.parentPath && (router !== mainRouter || !window.history.state?.fromSettingsEntry)) router.replace(props.parentPath);
	else if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace(props.fallback ?? '/');
}
</script>
