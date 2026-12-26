<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal
	ref="modal"
	v-slot="{ type, maxHeight }"
	:manualShowing="manualShowing"
	:zPriority="'high'"
	:anchorElement="anchorElement"
	:transparentBg="true"
	:preferMoreSpace="preferMoreSpace"
	:preferType="compact && prefer.s.menuStyle === 'auto' ? 'drawer' : 'auto'"
	:returnFocusTo="returnFocusTo"
	@click="menu?.close()"
	@esc="menu?.close()"
	@close="onModalClose"
	@closed="onModalClosed"
>
	<MkMenu
		ref="menu"
		:items="items"
		:menuTitle="menuTitle"
		:align="align"
		:width="width"
		:max-height="maxHeight"
		:asDrawer="type === 'drawer'"
		:debugDisablePredictionCone="debugDisablePredictionCone"
		:debugShowPredictionCone="debugShowPredictionCone"
		:class="{ [$style.drawer]: type === 'drawer' }"
		@close="onMenuClose"
		@hide="hide"
	/>
</MkModal>
</template>

<script lang="ts" setup>
import { ref, useTemplateRef } from 'vue';
import { prefer } from '@/preferences.js';
import MkModal from './MkModal.vue';
import MkMenu from './MkMenu.vue';
import type { MenuItem } from '@/types/menu.js';

defineProps<{
	items: MenuItem[];
	menuTitle?: string;
	preferMoreSpace?: boolean;
	align?: 'center' | string;
	width?: number;
	anchorElement?: HTMLElement | null;
	returnFocusTo?: HTMLElement | null;
	debugDisablePredictionCone?: boolean;
	debugShowPredictionCone?: boolean;
}>();

const emit = defineEmits<{
	(ev: 'closed'): void;
	(ev: 'closing'): void;
}>();

const compact = window.matchMedia('(max-width: 600px)').matches;
const modal = useTemplateRef('modal');
const menu = useTemplateRef('menu');
const manualShowing = ref(true);
const hiding = ref(false);

function onModalClose() {
	emit('closing');
}

function onMenuClose() {
	if (hiding.value) {
		// hidingであればclosedを発火
		emit('closed');
	} else {
		close();
	}
}

function onModalClosed() {
	if (!hiding.value) {
		// hidingでなければclosedを発火
		emit('closed');
	}
}

function hide() {
	hiding.value = true;
	close();
}

function close() {
	manualShowing.value = false;

	// closeは呼ぶ必要がある
	modal.value?.close();
}
</script>

<style lang="scss" module>
.drawer {
	border-radius: 24px;
	border-bottom-right-radius: 0;
	border-bottom-left-radius: 0;
}
</style>
