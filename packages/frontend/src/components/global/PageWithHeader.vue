<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" :class="reversed ? '_pageScrollableReversed' : '_pageScrollable'">
	<MkStickyContainer :class="{ [$style.panel]: panel }">
		<template #header>
			<slot v-if="$slots.header" name="header"/>
			<MkPageHeader v-else-if="prefer.s.showPageTabBarBottom && (props.tabs?.length ?? 0) > 0" v-bind="pageHeaderPropsWithoutTabs"/>
			<MkPageHeader v-else v-model:tab="tab" v-bind="pageHeaderProps"/>
		</template>
		<div :class="$style.body">
			<MkSwiper v-if="prefer.s.enableHorizontalSwipe && swipable && (props.tabs?.length ?? 1) > 1" v-model:tab="tab" :class="$style.swiper" :tabs="props.tabs ?? []">
				<slot></slot>
			</MkSwiper>
			<slot v-else></slot>
		</div>
		<template #footer>
			<slot name="footer"></slot>
			<div v-if="prefer.s.showPageTabBarBottom && (props.tabs?.length ?? 0) > 0" :class="$style.footerTabs">
				<MkTabs v-model:tab="tab" :tabs="props.tabs" :centered="true" :tabHighlightUpper="true"/>
			</div>
		</template>
	</MkStickyContainer>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, provide, ref, useTemplateRef, useSlots } from 'vue';
import { scrollInContainer } from '@@/js/scroll.js';
import type { PageHeaderProps } from './MkPageHeader.vue';
import { useScrollPositionKeeper } from '@/composables/use-scroll-position-keeper.js';
import MkSwiper from '@/components/MkSwiper.vue';
import { useRouter } from '@/router.js';
import { prefer } from '@/preferences.js';
import MkTabs from '@/components/MkTabs.vue';

const props = withDefaults(defineProps<PageHeaderProps & {
	reversed?: boolean;
	swipable?: boolean;
}>(), {
	reversed: false,
	swipable: true,
});

const communityPanel = inject('communityPanel', ref(false));
const slots = useSlots();
const panel = computed(() => communityPanel.value && !slots.header);
provide('communityPanel', ref(false));

const pageHeaderProps = computed(() => {
	const { reversed, tab, ...rest } = props;
	return { ...rest, communityPanel: panel.value };
});

const pageHeaderPropsWithoutTabs = computed(() => {
	const { reversed, tabs, ...rest } = props;
	return { ...rest, communityPanel: panel.value };
});

const tab = defineModel<string>('tab');
const rootEl = useTemplateRef('rootEl');

useScrollPositionKeeper(rootEl);

const router = useRouter();

router.useListener('same', () => {
	// Cached views also receive router events. Keep their reading position.
	if (rootEl.value?.isConnected) scrollToTop();
});

function scrollToTop() {
	if (rootEl.value) scrollInContainer(rootEl.value, { top: 0, behavior: 'smooth' });
}

defineExpose({
	scrollToTop,
});
</script>

<style lang="scss" module>
.panel {
	width: min(100%, var(--MI-adminPanelWidth, 720px));
	margin: 0 auto 24px;
	background: var(--MI_THEME-panel);
	box-shadow: var(--home-shadow);
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
	overflow-wrap: anywhere;
	--MI_SPACER-max: 26px;

	.body, .swiper { min-height: 0; }

	@media (max-width: 710px) {
		margin: 0 auto;
		min-height: 100cqh;
		padding-bottom: env(safe-area-inset-bottom);
		box-sizing: border-box;
		border-radius: 0;
		--MI_SPACER-min: 17px;
	}
}

.body, .swiper {
	min-height: calc(100cqh - (var(--MI-stickyTop, 0px) + var(--MI-stickyBottom, 0px)));
}

.footerTabs {
	background: color(from var(--MI_THEME-pageHeaderBg) srgb r g b / 0.75);
	-webkit-backdrop-filter: var(--MI-blur, blur(15px));
	backdrop-filter: var(--MI-blur, blur(15px));
	border-top: solid 0.5px var(--MI_THEME-divider);
}
</style>
