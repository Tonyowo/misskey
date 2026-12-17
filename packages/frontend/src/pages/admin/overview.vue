<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
<div class="_spacer" style="--MI_SPACER-w: 1000px;">
	<div :class="$style.root">
		<MkFoldableSection :class="[$style.section, $style.full]">
			<template #header>{{ i18n.ts.statistics }}</template>
			<XStats/>
		</MkFoldableSection>

		<MkFoldableSection :class="$style.section">
			<template #header>{{ i18n.ts._communityTools.active }}</template>
			<XActiveUsers/>
		</MkFoldableSection>

		<MkFoldableSection :class="$style.section">
			<template #header>{{ i18n.ts.recentlyRegisteredUsers }}</template>
			<XUsers/>
		</MkFoldableSection>

		<MkFoldableSection :class="[$style.section, $style.full]">
			<template #header>{{ i18n.ts._communityTools.heatmap }}</template>
			<XHeatmap/>
		</MkFoldableSection>

		<MkFoldableSection :class="[$style.section, $style.full]">
			<template #header>{{ i18n.ts._communityTools.retention }}</template>
			<MkA class="_link" to="/admin/community-pulse"><i class="ti ti-chart-line"></i> {{ i18n.ts._communityPulse.title }}</MkA>
			<XRetention/>
		</MkFoldableSection>

		<MkFoldableSection :class="$style.section">
			<template #header>{{ i18n.ts._communityTools.moderators }}</template>
			<XModerators/>
		</MkFoldableSection>

		<MkFoldableSection :class="$style.section">
			<template #header>{{ i18n.ts.federation }}</template>
			<XFederation/>
		</MkFoldableSection>

		<MkFoldableSection :class="[$style.section, $style.full]">
			<template #header>{{ i18n.ts._communityTools.servers }}</template>
			<XInstances/>
		</MkFoldableSection>

		<MkFoldableSection :class="[$style.section, $style.full]">
			<template #header>{{ i18n.ts._communityTools.requests }}</template>
			<XApRequests/>
		</MkFoldableSection>

		<MkFoldableSection :class="$style.section">
			<template #header>{{ i18n.ts._communityPanel.deliver }}</template>
			<XQueue domain="deliver"/>
		</MkFoldableSection>

		<MkFoldableSection :class="$style.section">
			<template #header>{{ i18n.ts._communityPanel.inbox }}</template>
			<XQueue domain="inbox"/>
		</MkFoldableSection>
	</div>
</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import XFederation from './overview.federation.vue';
import XInstances from './overview.instances.vue';
import XQueue from './overview.queue.vue';
import XApRequests from './overview.ap-requests.vue';
import XUsers from './overview.users.vue';
import XActiveUsers from './overview.active-users.vue';
import XStats from './overview.stats.vue';
import XRetention from './overview.retention.vue';
import XModerators from './overview.moderators.vue';
import XHeatmap from './overview.heatmap.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import MkFoldableSection from '@/components/MkFoldableSection.vue';

definePage(() => ({
	title: i18n.ts._communityTools.overview,
	icon: 'ti ti-dashboard',
}));
</script>

<style lang="scss" module>
.root {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	align-items: start;
	gap: 16px;
}

.section {
	min-width: 0;
	padding: clamp(12px, 2cqi, 18px);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-panel);
}

@container adminForm (min-width: 780px) {
	.root { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.full { grid-column: 1 / -1; }
}
</style>
