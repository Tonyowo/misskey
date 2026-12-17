<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div :class="tools.page">
		<MkSample/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import tools from './tools.module.scss';
import { computed } from 'vue';
import MkSample from '@/components/MkPreview.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';

definePage(computed(() => ({
	title: i18n.ts._toolbox.preview,
	icon: 'ti ti-eye',
})));
</script>
