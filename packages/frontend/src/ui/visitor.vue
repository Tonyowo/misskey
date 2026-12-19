<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<button v-if="!narrow && isNote" type="button" class="_button" :class="$style.skip" @click="skipToNote">
		{{ i18n.ts._communityViewing.skipToNote }}
	</button>
	<div v-if="!narrow && !isRoot" :class="$style.side">
		<div :class="$style.sideBanner" :style="{ backgroundImage: instance.backgroundImageUrl ? `url(${ instance.backgroundImageUrl })` : 'none' }"></div>
		<div :class="$style.sideDashboard">
			<MkVisitorDashboard/>
		</div>
	</div>

	<div :class="$style.main">
		<div v-if="narrow && !isRoot" :class="$style.header">
			<span :class="$style.headerTitle">
				<img :src="instance.iconUrl || '/vite/wowcool.png'" :alt="instanceName" draggable="false" :class="$style.headerIcon"/>
			</span>
			<MkButton rounded :class="$style.signin" data-testid="signin" @click="signin">{{ i18n.ts.login }}</MkButton>
			<MkButton primary rounded data-testid="signup" @click="signup">{{ i18n.ts._communityLayout.newAccount }}</MkButton>
		</div>
		<div ref="content" :class="$style.content" :tabindex="!narrow && isNote ? -1 : undefined">
			<RouterView/>
		</div>
	</div>
</div>
<XCommon/>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, provide, ref, computed, defineAsyncComponent, useTemplateRef } from 'vue';
import { instanceName } from '@@/js/config.js';
import XCommon from './_common_/common.vue';
import type { PageMetadata } from '@/page.js';
import { instance } from '@/instance.js';
import { provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import { i18n } from '@/i18n.js';
import { mainRouter } from '@/router.js';
import { DI } from '@/di.js';
import { signin, signup } from '@/utility/please-login.js';
import MkButton from '@/components/MkButton.vue';

const MkVisitorDashboard = defineAsyncComponent(() => import('@/components/MkVisitorDashboard.vue'));

const isRoot = computed(() => mainRouter.currentRoute.value.name === 'index');

const isNote = computed(() => mainRouter.currentRoute.value.name === 'note');
const content = useTemplateRef('content');

function skipToNote() {
	const panel = content.value;
	if (!panel) return;
	const route = mainRouter.current;
	const selector = `[data-visitor-note-body="${CSS.escape(String(route.props.get('noteId')))}"]`;

	function focusBody() {
		const body = panel?.querySelector<HTMLElement>(selector);
		if (!body) return false;
		body.focus({ preventScroll: true });
		body.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
		return true;
	}

	if (focusBody()) return;

	// Allow skipping while the route loads, without stealing focus if the user moves on.
	panel.focus();
	const pending = new MutationObserver(() => {
		if (mainRouter.current !== route || window.document.activeElement !== panel || focusBody()) pending.disconnect();
	});
	panel.addEventListener('blur', () => pending.disconnect(), { once: true });
	pending.observe(panel, { childList: true, subtree: true });
}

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
</script>

<style lang="scss" module>
.root {
	display: flex;
	height: 100dvh;
	overflow: clip;
}

.skip {
	position: fixed;
	z-index: 1000;
	inset-block-start: 12px;
	inset-inline-start: 12px;
	padding: 12px 20px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-weight: bold;
	outline: 3px solid var(--MI_THEME-fg);

	&:not(:focus) {
		clip-path: inset(50%);
		pointer-events: none;
	}
}

.main {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-width: 0;
}

.header {
	flex: none;
	padding: 10px 12px;
	gap: 8px;
	display: flex;
	align-items: center;
	background: var(--MI_THEME-panel);
}

.header .signin {
	min-width: 64px;
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-accent);

	&:not(:disabled):is(:hover, :active) {
		background: var(--MI_THEME-accentedBg);
	}
}

.header > button {
	min-height: 44px;
}

.headerIcon {
	width: 44px;
	height: 44px;
	object-fit: contain;
}

.headerTitle {
	display: flex;
	align-items: center;
	margin-inline-end: auto;
	min-height: 44px;
	> span {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-weight: bold;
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
	flex: 1;
	min-height: 0;
}
</style>
