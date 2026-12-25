<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="show" ref="el" :class="[$style.root, { [$style.panel]: communityPanel, [$style.home]: communityHome && hasTabs }]">
	<div :class="[$style.upper, { [$style.reserveActions]: reserveActions, [$style.slim]: narrow, [$style.thin]: thin_ }]">
		<button v-if="communityPanel" type="button" class="_button" :class="$style.button" :aria-label="i18n.ts.goBack" @click="goBack"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
		<span v-else-if="!thin_ && mobileLayout && communityHome && props.displayMyAvatar && $i" :class="$style.button">
			<MkAvatar :class="$style.avatar" :user="$i" :link="false" :preview="false"/>
		</span>
		<button v-else-if="!thin_ && !mobileLayout && (narrow || deviceKind === 'smartphone') && props.displayMyAvatar && $i" type="button" class="_button" :aria-label="i18n.ts.switchAccount" aria-haspopup="menu" @click="openAccountMenu">
			<MkAvatar :class="$style.avatar" :user="$i"/>
		</button>
		<div v-else-if="!thin_ && narrow && !hideTitle" :class="$style.buttons"></div>

		<template v-if="pageMetadata">
			<div v-if="!hideTitle" :class="$style.titleContainer" @click="top">
				<div v-if="pageMetadata.avatar" :class="$style.titleAvatarContainer">
					<MkAvatar :class="$style.titleAvatar" :user="pageMetadata.avatar" indicator/>
				</div>
				<i v-else-if="pageMetadata.icon" :class="[$style.titleIcon, pageMetadata.icon]"></i>

				<div class="_nowrap" :class="$style.title">
					<MkUserName v-if="pageMetadata.userName" :user="pageMetadata.userName" :nowrap="true"/>
					<div v-else-if="pageMetadata.title" class="_nowrap">{{ pageMetadata.title }}</div>
					<div v-if="pageMetadata.subtitle" :class="$style.subtitle">
						{{ pageMetadata.subtitle }}
					</div>
				</div>
			</div>
			<XTabs v-if="(!narrow && !communityPanel) || hideTitle" :class="$style.tabs" :tab="tab" :tabs="tabs" :rootEl="el" @update:tab="key => emit('update:tab', key)" @tabClick="onTabClick"/>
		</template>
		<div v-if="(!thin_ && narrow && !hideTitle) || (actions && actions.length > 0)" :class="$style.buttons">
			<template v-for="action in actions">
				<button v-tooltip.noDelay="action.text" :aria-label="action.text" :disabled="action.disabled" class="_button" :class="[$style.button, { [$style.highlighted]: action.highlighted }]" @click.stop="action.handler" @touchstart="preventDrag"><i :class="action.icon"></i></button>
			</template>
		</div>
	</div>
	<div v-if="(narrow || communityPanel) && !hideTitle && hasTabs" :class="[$style.lower, { [$style.slim]: narrow, [$style.thin]: thin_ }]">
		<XTabs :class="$style.tabs" :tab="tab" :tabs="tabs" :rootEl="el" @update:tab="key => emit('update:tab', key)" @tabClick="onTabClick"/>
	</div>
</div>
</template>

<script lang="ts">
import type { PageHeaderItem } from '@/types/page-header.js';
import type { PageMetadata } from '@/page.js';
import type { Tab } from './MkPageHeader.tabs.vue';

export type PageHeaderProps = {
	overridePageMetadata?: PageMetadata;
	tabs?: Tab[];
	tab?: string;
	reserveActions?: boolean;
	actions?: PageHeaderItem[] | null;
	thin?: boolean;
	hideTitle?: boolean;
	canOmitTitle?: boolean;
	displayMyAvatar?: boolean;
	communityHome?: boolean;
	communityPanel?: boolean;
};
</script>

<script lang="ts" setup>
import { onMounted, onUnmounted, ref, inject, useTemplateRef, computed } from 'vue';
import { scrollToTop } from '@@/js/scroll.js';
import XTabs from './MkPageHeader.tabs.vue';
import { getAccountMenu } from '@/accounts.js';
import { deviceKind } from '@/utility/device-kind.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';
import { DI } from '@/di.js';
import * as os from '@/os.js';

const props = withDefaults(defineProps<PageHeaderProps>(), {
	tabs: () => ([] as Tab[]),
});

const router = useRouter();

function goBack() {
	if (router === mainRouter && window.history.state?.fromApp) {
		window.history.back();
	} else if (router.currentRoute.value.path === '/admin' && router.currentRef.value.child?.route.name !== 'overview') {
		router.replace('/admin');
	} else {
		router.replace('/');
	}
}

const emit = defineEmits<{
	(ev: 'update:tab', key: string): void;
}>();

//const viewId = inject(DI.viewId);
const mobileLayout = inject('communityMobileLayout', ref(false));
const injectedPageMetadata = inject(DI.pageMetadata, ref(null));
const pageMetadata = computed(() => props.overridePageMetadata ?? injectedPageMetadata.value);

const omitHeaderTitle = inject('shouldOmitHeaderTitle', false);
const hideTitle = computed(() => omitHeaderTitle || props.hideTitle || (!props.communityPanel && props.canOmitTitle && props.tabs.length > 0));
const thin_ = props.thin || inject('shouldHeaderThin', false);

const el = useTemplateRef('el');
const narrow = ref(false);
const hasTabs = computed(() => props.tabs.length > 0);
const hasActions = computed(() => props.actions && props.actions.length > 0);
const show = computed(() => {
	return !hideTitle.value || hasTabs.value || hasActions.value;
});

const preventDrag = (ev: TouchEvent) => {
	ev.stopPropagation();
};

const top = () => {
	if (el.value) {
		scrollToTop(el.value as HTMLElement, { behavior: 'smooth' });
	}
};

async function openAccountMenu(ev: PointerEvent) {
	const anchor = ev.currentTarget;
	const menuItems = await getAccountMenu({
		withExtraOperation: true,
	});

	os.popupMenu(menuItems, anchor);
}

function onTabClick(): void {
	top();
}

let ro: ResizeObserver | null;

onMounted(() => {
	if (el.value && el.value.parentElement) {
		narrow.value = el.value.parentElement.offsetWidth < 500;
		ro = new ResizeObserver((entries, observer) => {
			if (el.value && el.value.parentElement && window.document.body.contains(el.value as HTMLElement)) {
				narrow.value = el.value.parentElement.offsetWidth < 500;
			}
		});
		ro.observe(el.value.parentElement as HTMLElement);
	}
});

onUnmounted(() => {
	if (ro) ro.disconnect();
});
</script>

<style lang="scss" module>
.root {
	background: color(from var(--MI_THEME-pageHeaderBg) srgb r g b / 0.75);
	-webkit-backdrop-filter: var(--MI-blur, blur(15px));
	backdrop-filter: var(--MI-blur, blur(15px));
	border-bottom: solid 0.5px transparent;
	width: 100%;
	color: var(--MI_THEME-pageHeaderFg);
}

@container style(--MI_THEME-pageHeaderBg: var(--MI_THEME-bg)) {
	.root {
		border-bottom: solid 0.5px var(--MI_THEME-divider);
	}
}

.panel {
	background: var(--MI_THEME-panel);
	border-radius: 0;
	border-bottom: 1px solid var(--MI_THEME-divider);

	.upper {
		--height: var(--community-header-height, 58px);
		--margin: 0;
		display: grid;
		grid-template-columns: minmax(44px, 1fr) minmax(0, auto) minmax(max-content, 1fr);
		padding-inline: 6px;
		box-sizing: border-box;
	}

	.titleContainer {
		margin: auto;
		max-width: 100%;
		font-size: 1.07rem;
	}

	.titleIcon { display: none; }
	.buttons { justify-self: end; min-width: 0; }
	.button { width: 44px; font-size: 18px; }
}

.upper,
.lower {
	width: 100%;
	background: transparent;
}

.upper {
	--height: 50px;
	--margin: var(--MI-margin);
	display: flex;
	gap: var(--margin);
	align-items: center;
	height: var(--height);

	.tabs:first-child,
	&:not(.slim) > :not(.titleContainer) ~ .tabs {
		margin-left: auto;
		padding: 0 12px;
	}

	.tabs {
		margin-right: auto;
	}

	&.thin {
		--height: 44px;
		--margin: 8px;

		> .buttons {
			> .button {
				font-size: 0.9em;
			}
		}
	}

	&.slim {
		text-align: center;

		.titleContainer {
			margin: 0 auto;
			max-width: 100%;
		}
	}
}

.lower {
	--height: 44px;
	height: var(--height);
}

.buttons {
	flex-shrink: 0;
	display: flex;
	align-items: center;
	min-width: var(--height);
	height: var(--height);
	&:empty {
		width: var(--height);
	}
}

.avatar {
	$size: 32px;
	display: inline-block;
	width: $size;
	height: $size;
	vertical-align: bottom;
	margin: 0 8px;
}

.button {
	display: flex;
	align-items: center;
	justify-content: center;
	height: var(--height);
	width: max(44px, calc(var(--height) - 8px));
	box-sizing: border-box;
	position: relative;
	border-radius: 5px;

	&:is(button):hover {
		background: rgba(0, 0, 0, 0.05);
	}

	&.highlighted {
		color: var(--MI_THEME-accent);
	}
}

.fullButton {
	& + .fullButton {
		margin-left: 12px;
	}
}

.titleContainer {
	display: flex;
	align-items: center;
	min-width: 0;
	max-width: min(30vw, 400px);
	overflow: clip;
	white-space: nowrap;
	text-align: left;
	font-weight: bold;
	flex-shrink: 1;
	margin-left: 24px;
}

.titleAvatarContainer {
	$size: 32px;
	contain: strict;
	overflow: clip;
	width: $size;
	height: $size;
	padding: 8px;
	flex-shrink: 0;
}

.titleAvatar {
	width: 100%;
	height: 100%;
	pointer-events: none;
}

.titleIcon {
	margin-right: 8px;
	width: 16px;
	text-align: center;
}

.title {
	min-width: 0;
	line-height: 1.1;
}

.subtitle {
	opacity: 0.6;
	font-size: 0.8em;
	font-weight: normal;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;

	&.activeTab {
		text-align: center;

		> .chevron {
			display: inline-block;
			margin-left: 6px;
		}
	}
}

.root.home {
	max-width: var(--home-width);
	margin-inline: auto;
	background: var(--MI_THEME-panel);
	border: 0;
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);

	.upper {
		--height: var(--community-header-height, 58px);
		--margin: 0;
		display: grid;
		grid-template-columns: var(--height) minmax(0, 1fr) var(--height);

		&:not(.reserveActions):has(> .buttons > .button:nth-child(2)) {
			grid-template-columns: var(--height) minmax(0, 1fr) 88px;
			> .buttons > .button { width: 44px; }
		}

		// Discovery has two actions on recommendations and one on the other tabs.
		&.reserveActions {
			grid-template-columns: 88px minmax(0, 1fr) 88px;
			> .buttons {
				justify-content: flex-end;
				> .button { width: 44px; }
			}
		}
	}

	.upper > .tabs {
		grid-column: 2;
		width: 100%;
		padding: 0;
		font-size: 1.07rem;
		--home-tab-padding: 17px;
		--home-underline-inset: 11px;
		--home-underline: var(--MI_THEME-brand, var(--MI_THEME-accent));
		--home-tab-color: var(--home-ink);
		--home-tab-weight: 400;
	}

	.button {
		width: var(--height);
		color: var(--home-ink);
		font-size: 18px;
	}

	@media (max-width: 960px) {
		border-radius: 0;
	}

	@media (max-width: 600px) {

		.upper {
			--height: var(--community-header-height, 54px);

			> .button {
				padding-left: 10px;
			}
		}

		.upper > .tabs {
			font-size: 1rem;
			--home-tab-padding: clamp(7px, 3vw, 11.5px);
			--home-underline-inset: 8.5px;
		}
	}

	@media (max-width: 374px) {
		.upper > .tabs {
			font-size: .93rem;
			--home-tab-padding: 8.5px;
			--home-underline-inset: 5.5px;
		}
	}
}
</style>
