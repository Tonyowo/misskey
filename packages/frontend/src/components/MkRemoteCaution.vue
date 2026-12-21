<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.root, { [$style.archive]: archived || limited }]">
	<i class="ti" :class="archived ? 'ti-history' : limited ? 'ti-info-circle' : 'ti-alert-triangle'" aria-hidden="true"></i>
	<div>
		<template v-if="archived">
			<strong>{{ i18n.ts._communityViewing.archive }}</strong>
			{{ post ? i18n.ts._communityViewing.archivePost : i18n.ts._communityViewing.archiveUser }}
		</template>
		<template v-else-if="limited">{{ i18n.ts._communityViewing.limited }}</template>
		<template v-else>{{ i18n.ts.remoteUserCaution }}</template>
		<a v-if="source" :class="$style.link" :href="source" rel="nofollow noopener noreferrer" target="_blank">{{ archived ? i18n.ts._communityViewing.openSourcePage : i18n.ts.showOnRemote }}</a>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { remoteSource } from '@/utility/archived-content.js';

const props = defineProps<{
	href?: string | null;
	post?: boolean;
	limited?: boolean;
}>();

const archived = computed(() => !props.limited && instance.federation === 'none');
const source = computed(() => remoteSource(props.href));
</script>

<style lang="scss" module>
.archive {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-fg);

	> i {
		color: var(--MI_THEME-accent);
	}

	strong {
		display: block;
	}
}

.root {
	display: flex;
	gap: 8px;
	line-height: 1.6;
	font-size: 0.875em;
	padding: 12px 16px;
	border-radius: var(--MI-radius);
	overflow-wrap: anywhere;

	&:not(.archive) {
		background: var(--MI_THEME-infoWarnBg);
		color: var(--MI_THEME-infoWarnFg);
	}
}

.link {
	margin-left: 4px;
	color: var(--MI_THEME-accent);
}
</style>
