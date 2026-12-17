<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_gaps_m" :class="tools.page">
		<div v-if="instance.ads.length > 0" class="_gaps">
			<MkAd v-for="ad in instance.ads" :key="ad.id" :specify="ad"/>
		</div>
		<div v-else :class="tools.summary">{{ i18n.ts._toolbox.adEmpty }}</div>
		<MkA to="/about" :class="tools.row">
			<i class="ti ti-info-circle" aria-hidden="true"></i>{{ i18n.ts._communityLayout.about }}<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import tools from './tools.module.scss';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';

definePage(() => ({
	title: i18n.ts._toolbox.adInfo,
	icon: 'ti ti-ad',
}));
</script>

