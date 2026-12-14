<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div v-if="!narrow && !isRoot" :class="$style.side">
		<div :class="$style.sideBanner" :style="{ backgroundImage: instance.backgroundImageUrl ? `url(${ instance.backgroundImageUrl })` : 'none' }"></div>
		<div :class="$style.sideDashboard">
			<MkVisitorDashboard/>
		</div>
	</div>

	<div :class="$style.main">
		<div v-if="narrow && !isRoot" :class="$style.header">
			<img :src="instance.iconUrl || '/favicon.ico'" alt="" :class="$style.headerIcon"/>
			<MkA to="/" :class="$style.headerTitle">{{ instanceName }}</MkA>
			<MkButton primary rounded :class="$style.headerButton" @click="goHome">{{ i18n.ts.signup }}</MkButton>
		</div>
		<div :class="$style.content">
			<RouterView/>
		</div>
	</div>
</div>
<XCommon/>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, provide, ref, computed, defineAsyncComponent } from 'vue';
import { instanceName } from '@@/js/config.js';
import XCommon from './_common_/common.vue';
import type { PageMetadata } from '@/page.js';
import { instance } from '@/instance.js';
import { provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import { i18n } from '@/i18n.js';
import { mainRouter } from '@/router.js';
import { DI } from '@/di.js';
import MkButton from '@/components/MkButton.vue';

const MkVisitorDashboard = defineAsyncComponent(() => import('@/components/MkVisitorDashboard.vue'));

const isRoot = computed(() => mainRouter.currentRoute.value.name === 'index');

const pageMetadata = ref<null | PageMetadata>(null);

provide(DI.router, mainRouter);
provideMetadataReceiver((metadataGetter) => {
	const info = metadataGetter();
	pageMetadata.value = info;
	if (pageMetadata.value) {
		if (isRoot.value && pageMetadata.value.title === instanceName) {
			window.document.title = pageMetadata.value.title;
		} else {
			window.document.title = `${pageMetadata.value.title} | ${instanceName}`;
		}
	}
});
provideReactiveMetadata(pageMetadata);

const desktop = window.matchMedia('(min-width: 1280px)');
const narrow = ref(!desktop.matches);

function updateLayout() {
	narrow.value = !desktop.matches;
}

desktop.addEventListener('change', updateLayout);
onBeforeUnmount(() => desktop.removeEventListener('change', updateLayout));

function goHome() {
	mainRouter.push('/');
}
</script>

<style lang="scss" module>
.root {
	display: flex;
	height: 100dvh;
	overflow: clip;
}

.main {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-width: 0;
}

.header {
	padding: 16px;
	display: flex;
	align-items: center;
	background: var(--MI_THEME-panel);
}

.headerIcon {
	width: 48px;
	vertical-align: bottom;
	border-radius: 8px;
}

.headerTitle {
	margin: 0 16px;
	font-weight: bold;
}

.headerButton {
	margin-left: auto;
}

.side {
	position: relative;
	width: 500px;
	overflow-y: scroll;
	background: var(--MI_THEME-accent);
}

// Keep the post in view while the media query event is queued.
@media (width < 1280px) {
	.side {
		display: none;
	}
}

.sideBanner {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	aspect-ratio: 1.5;
	background-position: center;
	background-size: cover;
	-webkit-mask-image: linear-gradient(rgba(0, 0, 0, 1.0), transparent);
	mask-image: linear-gradient(rgba(0, 0, 0, 1.0), transparent);
}

.sideDashboard {
	padding: 32px;
}

.content {
	display: flex;
	flex-direction: column;
	height: 100dvh;
}
</style>
