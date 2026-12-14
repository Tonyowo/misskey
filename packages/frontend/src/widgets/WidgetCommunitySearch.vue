<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.tools">
	<MkA to="/search" :class="$style.search"><i class="ti ti-search" aria-hidden="true"></i>{{ i18n.ts.search }}</MkA>
	<div v-if="widgetProps.showLinks" :class="$style.links">
		<MkA to="/explore#users"><i class="ti ti-user-plus" aria-hidden="true"></i>{{ i18n.ts._community.explorePeople }}</MkA>
		<MkA to="/explore#topics"><i class="ti ti-hash" aria-hidden="true"></i>{{ i18n.ts._community.topic }}</MkA>
		<MkA to="/explore#events"><i class="ti ti-calendar" aria-hidden="true"></i>{{ i18n.ts._communityGrowth.events }}</MkA>
	</div>
</div>
</template>

<script lang="ts" setup>
import { useWidgetPropsManager } from './widget.js';
import type { WidgetComponentEmits, WidgetComponentExpose, WidgetComponentProps } from './widget.js';
import type { FormWithDefault, GetFormResultType } from '@/utility/form.js';
import { i18n } from '@/i18n.js';

const name = 'communitySearch';

const widgetPropsDef = {
	showLinks: {
		type: 'boolean',
		label: i18n.ts._community.showShortcuts,
		default: true,
	},
} satisfies FormWithDefault;

type WidgetProps = GetFormResultType<typeof widgetPropsDef>;

const props = defineProps<WidgetComponentProps<WidgetProps>>();
const emit = defineEmits<WidgetComponentEmits<WidgetProps>>();

const { widgetProps, configure } = useWidgetPropsManager(name,
	widgetPropsDef,
	props,
	emit,
);

defineExpose<WidgetComponentExpose>({
	name,
	configure,
	id: props.widget ? props.widget.id : null,
});
</script>

<style module lang="scss">
.tools {
	padding: 14px;

	a {
		display: flex;
		align-items: center;
		gap: 6px;
		border-radius: 12px;

		&:hover {
			background: var(--MI_THEME-panelHighlight);
			text-decoration: none;
		}
	}
}

.search {
	background: var(--MI_THEME-bg);
	padding: 12px 14px;
}

.links {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	margin-top: 8px;
	font-size: .92em;

	a {
		padding: 10px 2px;
		justify-content: center;
		flex-wrap: wrap;
		overflow-wrap: anywhere;
	}
}
</style>
