<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer">
		<MkResult type="notFound" :text="i18n.ts._communityEditor.missing">
			<p>{{ i18n.ts.notFoundDescription }}</p>
			<MkButton type="routerLink" to="/explore" primary rounded style="margin-inline: auto;">{{ i18n.ts.explore }}</MkButton>
			<MkA to="/" class="_link">{{ i18n.ts.home }}</MkA>
		</MkResult>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { pleaseLogin } from '@/utility/please-login.js';

const props = defineProps<{
	showLoginPopup?: boolean;
}>();

if (props.showLoginPopup) {
	pleaseLogin({ path: '/' });
}

definePage(() => ({
	title: i18n.ts._communityEditor.missing,
	icon: 'ti ti-alert-triangle',
}));
</script>
