<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="modal" v-slot="{ type, maxHeight }" :preferType="preferedModalType" :anchor="anchor" :transparentBg="true" :anchorElement="anchorElement" @click="modal?.close()" @closed="emit('closed')" @esc="modal?.close()">
	<div class="szkkfdyq _popup _shadow" :class="{ community: prefer.r.communityDesktopNavigation.value, asDrawer: type === 'drawer' }" :style="{ maxHeight: maxHeight ? maxHeight + 'px' : '' }">
		<div class="main">
			<template v-for="item in items" :key="item.text">
				<button v-if="item.action != null" v-click-anime class="_button item" @click="$event => { item.action!($event); close(); }">
					<i class="icon" :class="item.icon"></i>
					<div class="text">{{ item.text }}</div>
					<span v-if="item.indicate && item.indicateValue" class="_indicateCounter indicatorWithValue">{{ item.indicateValue }}</span>
					<span v-else-if="item.indicate" class="indicator _blinkingIndicator"><i class="_indicatorCircle"></i></span>
				</button>
				<MkA v-else-if="item.to != null" v-click-anime :to="item.to" class="item" @click.passive="close()">
					<i class="icon" :class="item.icon"></i>
					<div class="text">{{ item.text }}</div>
					<span v-if="item.indicate && item.indicateValue" class="_indicateCounter indicatorWithValue">{{ item.indicateValue }}</span>
					<span v-else-if="item.indicate" class="indicator _blinkingIndicator"><i class="_indicatorCircle"></i></span>
				</MkA>
			</template>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, unref, useTemplateRef } from 'vue';
import MkModal from '@/components/MkModal.vue';
import { navbarItemDef } from '@/navbar.js';
import { deviceKind } from '@/utility/device-kind.js';
import { prefer } from '@/preferences.js';
import { communityExtras } from '@/utility/mobile-navigation.js';
import { getDesktopNavigationItems } from '@/utility/desktop-navigation.js';
import { getOverflowExcludedItems } from '@/utility/inbox-navigation.js';

const props = withDefaults(defineProps<{
	anchorElement?: HTMLElement | null;
	anchor?: { x: string; y: string; };
}>(), {
	anchorElement: null,
	anchor: () => ({ x: 'right', y: 'center' }),
});

const emit = defineEmits<{
	(ev: 'closed'): void;
}>();

const preferedModalType = (deviceKind === 'desktop' && props.anchorElement != null) ? 'popup' :
	deviceKind === 'smartphone' ? 'drawer' :
	'dialog';

const modal = useTemplateRef('modal');

const excludedItems = computed(() => getOverflowExcludedItems([...getDesktopNavigationItems(prefer.r.menu.value, prefer.r.communityDesktopNavigation.value), 'publish']));
const items = computed(() => (prefer.r.communityDesktopNavigation.value ? communityExtras : Object.keys(navbarItemDef)).filter(k => !excludedItems.value.has(k)).map(k => navbarItemDef[k]).filter(def => def.show == null || unref(def.show)).map(def => ({
	type: def.to ? 'link' : 'button',
	text: def.title,
	icon: def.icon,
	to: def.to,
	action: def.action,
	indicate: unref(def.indicated),
	indicateValue: unref(def.indicateValue),
})));

function close() {
	modal.value?.close();
}
</script>

<style lang="scss" scoped>
.szkkfdyq {
	max-height: 100%;
	width: min(460px, 100vw);
	margin: auto;
	padding: 24px;
	box-sizing: border-box;
	overflow: auto;
	overscroll-behavior: contain;
	text-align: left;
	border-radius: 16px;

	&.asDrawer {
		width: 100%;
		padding: 16px 16px max(env(safe-area-inset-bottom, 0px), 16px) 16px;
		border-radius: 24px;
		border-bottom-right-radius: 0;
		border-bottom-left-radius: 0;
		text-align: center;
	}

	> .main {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));

		> .item {
			position: relative;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			vertical-align: bottom;
			height: 100px;
			border-radius: 10px;
			padding: 10px;
			box-sizing: border-box;

			&:hover {
				color: var(--MI_THEME-accent);
				background: var(--MI_THEME-accentedBg);
				text-decoration: none;
			}

			> .icon {
				font-size: 24px;
				height: 24px;
			}

			> .text {
				margin-top: 12px;
				font-size: 0.8em;
				line-height: 1.5em;
				text-align: center;
			}

			> .indicatorWithValue {
				position: absolute;
				top: 32px;
				left: 16px;

				@media (max-width: 500px) {
					top: 16px;
					left: 8px;
				}
			}

			> .indicator {
				position: absolute;
				top: 32px;
				left: 32px;
				color: var(--MI_THEME-indicator);
				font-size: 8px;

				@media (max-width: 500px) {
					top: 16px;
					left: 16px;
				}
			}
		}
	}
}

.szkkfdyq.community > .main {
	grid-template-columns: repeat(4, minmax(0, 1fr));

	> .item {
		height: auto;
		min-height: 88px;
		padding: 8px 4px;
		overflow-wrap: anywhere;

		> .icon {
			color: var(--MI_THEME-accent);
		}

		&:nth-child(n+5) {
			grid-column: 1 / -1;
			flex-direction: row;
			justify-content: flex-start;
			min-height: 48px;
			gap: 12px;
			padding: 8px 12px;

			> .icon { font-size: 20px; height: auto; }
			> .text { margin: 0; font-size: 0.95em; }
			> .indicator, > .indicatorWithValue { position: static; margin-inline-start: auto; }
		}

		&:nth-child(5) {
			margin-top: 8px;
			border-top: 1px solid var(--MI_THEME-divider);
		}
	}
}
</style>
