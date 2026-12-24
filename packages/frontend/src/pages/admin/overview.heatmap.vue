<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<MkSelect v-model="src" :items="srcDef" style="margin: 0 0 12px 0;" small>
		<template #label>{{ i18n.ts._communityPanel.metric }}</template>
	</MkSelect>
	<MkHeatmap :src="src"/>
</div>
</template>

<script lang="ts" setup>
import MkHeatmap from '@/components/MkHeatmap.vue';
import MkSelect from '@/components/MkSelect.vue';
import { iAmAdmin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useMkSelect } from '@/composables/use-mkselect.js';

const {
	model: src,
	def: srcDef,
} = useMkSelect({
	items: [
		{ label: i18n.ts._communityTools.active, value: 'active-users' },
		{ label: i18n.ts.notes, value: 'notes' },
		...(iAmAdmin ? [
			{ label: i18n.ts._communityPanel.received, value: 'ap-requests-inbox-received' as const },
			{ label: i18n.ts._communityPanel.delivered, value: 'ap-requests-deliver-succeeded' as const },
			{ label: i18n.ts._communityPanel.deliveryFailed, value: 'ap-requests-deliver-failed' as const },
		] : []),
	],
	initialValue: 'active-users',
});
</script>

<style lang="scss" module>
.root {
	padding: 20px;
}
</style>
