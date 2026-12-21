<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" :class="[$style.root, { [$style.composer]: composer }]">
	<MkDraggable
		:modelValue="props.items"
		:class="$style.items"
		:direction="composer ? 'horizontal' : 'vertical'"
		@update:modelValue="items => emit('update:items', items)"
	>
		<template #default="{ item, index }">
			<div
				v-panel
				:data-grid-sort-id="item.id"
				:class="[
					$style.item,
					{
						[$style.itemWaiting]: item.preprocessing,
						[$style.itemCompleted]: item.uploaded,
						[$style.itemFailed]: item.uploadFailed,
						[$style.itemTouchDragging]: touchDraggingItemId === item.id,
						[$style.itemTouchDropTarget]: touchDropTargetItemId === item.id,
					},
				]"
				:style="{
					'--p': item.progress != null ? `${item.progress.value / item.progress.max * 100}%` : '0%',
					'--pp': item.preprocessProgress != null ? `${item.preprocessProgress * 100}%` : '100%',
					...getTouchDragStyle(item.id),
				}"
				:title="item.name"
				role="button"
				tabindex="0"
				@click="onActivate(item, $event)"
				@keydown.space.enter.self.prevent="onActivate(item, $event)"
				@contextmenu.prevent.stop="onContextmenu(item, $event)"
				@touchstart="onItemTouchStart(item, $event)"
			>
				<div :class="$style.itemThumbnail" :style="item.thumbnail && !item.isSensitive ? { backgroundImage: `url(${item.thumbnail})` } : undefined">
					<template v-if="composer && !item.isSensitive && item.file.type.startsWith('video/')">
						<video :src="item.objectUrl + '#t=0.1'" preload="metadata" muted playsinline aria-hidden="true"></video>
						<i class="ti ti-player-play" :class="$style.play" aria-hidden="true"></i>
					</template>
					<div v-else-if="!item.thumbnail" :class="$style.itemFallback">
						<i class="ti ti-file"></i>
					</div>
					<div v-if="item.isSensitive" :class="$style.itemSensitive">
						<i class="ti ti-eye-exclamation"></i>
					</div>
					</div>
				<div v-if="!composer" :class="$style.fileInfo">
					<strong class="_nowrap">{{ item.name }}</strong>
					<small v-if="item.uploadFailed" role="alert">{{ i18n.ts.error }}</small>
					<small v-else-if="item.uploaded">{{ i18n.ts.done }}</small>
					<small v-else-if="item.progress && item.progress.max > 0">{{ Math.round(item.progress.value / item.progress.max * 100) }}%</small>
					<small v-else-if="item.preprocessing">{{ i18n.ts.processing }}</small>
					<small v-else class="_nowrap">{{ item.caption || item.file.type }}</small>
				</div>
				<button
					type="button"
					class="_button"
					:class="$style.menuButton"
					:aria-label="i18n.ts.menu"
					draggable="false"
					@touchstart.stop
					@pointerdown.stop
					@click.stop.prevent="emit('showMenu', item, $event)"
				>
					<i class="ti ti-settings"></i>
				</button>
			</div>
			<template v-if="composer">
				<span :class="$style.position">{{ index + 1 + (offset ?? 0) }}</span>
				<button type="button" class="_button" :class="$style.remove" :disabled="locked || item.preprocessing || item.uploading" :aria-label="i18n.ts.remove + ' ' + item.name" @touchstart.stop @pointerdown.stop @click.stop="emit('remove', item)"><i class="ti ti-x" aria-hidden="true"></i></button>
			</template>
		</template>
		<template v-if="props.showAddButton && props.items.length > 0" #footer>
			<button
				v-panel
				type="button"
				:class="[$style.item, $style.addButton]"
				@click="emit('selectMore', $event)"
			>
				<template v-if="composer"><i class="ti ti-photo-plus" aria-hidden="true"></i> {{ i18n.ts.add }}</template>
				<template v-else><i class="ti ti-plus" aria-hidden="true"></i> {{ i18n.ts.add }}</template>
			</button>
		</template>
	</MkDraggable>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { isLink } from '@@/js/is-link.js';
import type { UploaderItem } from '@/composables/use-uploader.js';
import { useLongPressGridSort } from '@/composables/use-long-press-grid-sort.js';
import MkDraggable from '@/components/MkDraggable.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { getUploadName } from '@/composables/use-uploader.js';
import { isPreviewable, getType } from '@/utility/lightbox.js';
import type { Content } from '@/components/MkLightbox.item.vue';

const props = withDefaults(defineProps<{
	items: UploaderItem[];
	offset?: number;
	composer?: boolean;
	locked?: boolean;
	showAddButton?: boolean;
}>(), {
	showAddButton: false,
});

const emit = defineEmits<{
	(ev: 'remove', item: UploaderItem): void;
	(ev: 'update:items', items: UploaderItem[]): void;
	(ev: 'showMenu', item: UploaderItem, event: MouseEvent | PointerEvent | KeyboardEvent): void;
	(ev: 'showMenuViaContextmenu', item: UploaderItem, event: PointerEvent): void;
	(ev: 'selectMore', event: MouseEvent): void;
}>();

const rootEl = ref<HTMLElement | null>(null);
const {
	touchDraggingItemId,
	touchDropTargetItemId,
	onItemTouchStart,
	shouldSuppressActivation,
	getTouchDragStyle,
} = useLongPressGridSort({
	rootEl,
	getItems: () => props.items,
	onReorder: items => emit('update:items', items),
});

function onContextmenu(item: UploaderItem, ev: PointerEvent) {
	if (ev.target && isLink(ev.target as HTMLElement)) return;
	if (window.getSelection()?.toString() !== '') return;

	emit('showMenuViaContextmenu', item, ev);
}

async function onActivate(item: UploaderItem, ev: MouseEvent | KeyboardEvent) {
	if (shouldSuppressActivation()) return;
	if (isPreviewable(item.file.type)) {
		const contents = props.items
			.filter(item => isPreviewable(item.file.type))
			.map<Content>(item => ({
				id: item.id,
				type: getType(item.file.type),
				url: item.objectUrl,
				thumbnailUrl: item.thumbnail,
				filename: getUploadName(item),
			}));

		const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkLightbox.vue').then(x => x.default), {
		returnFocusTo: window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null,
			defaultIndex: contents.findIndex(content => content.id === item.id),
			contents: contents,
		}, {
			closed: () => dispose(),
		});
	} else if (ev instanceof KeyboardEvent) {
		emit('showMenu', item, ev);
	}
}
</script>

<style lang="scss" module>
@use './composer-tiles.scss' as tiles;
.root {
	position: relative;
}

.items {
	--tile-size: 104px;
	--tile-gap: 8px;
	align-items: flex-start;
	justify-content: flex-start;
	margin: calc(var(--tile-gap) / -2);
	max-width: min(100%, calc(var(--tile-size) * 3 + var(--tile-gap) * 3));

	> * {
		flex: 0 0 calc(100% / 3);
		max-width: calc(100% / 3);
		padding: calc(var(--tile-gap) / 2);
		box-sizing: border-box;
	}
}

.item {
	position: relative;
	display: block;
	width: 100%;
	aspect-ratio: 1;
	padding: 0;
	border: 0;
	border-radius: 12px;
	overflow: clip;
	cursor: grab;
	background: var(--MI_THEME-panel);
	-webkit-touch-callout: none;
	user-select: none;

	&:active {
		cursor: grabbing;
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
		outline-offset: 3px;
	}

	&::before {
		content: '';
		display: block;
		position: absolute;
		top: 0;
		left: 0;
		width: var(--p);
		height: 100%;
		background: color(from var(--MI_THEME-accent) srgb r g b / 0.5);
		transition: width 0.2s ease, left 0.2s ease;
	}

	&.itemWaiting {
		&::after {
			--c: color(from var(--MI_THEME-accent) srgb r g b / 0.25);

			content: '';
			display: block;
			position: absolute;
			top: 0;
			left: 0;
			width: var(--pp, 100%);
			height: 100%;
			background: linear-gradient(-45deg, transparent 25%, var(--c) 25%,var(--c) 50%, transparent 50%, transparent 75%, var(--c) 75%, var(--c));
			background-size: 25px 25px;
			animation: stripe .8s infinite linear;
		}
	}

	&.itemCompleted {
		&::before {
			left: 100%;
			width: var(--p);
		}
		box-shadow: inset 0 0 0 1px color(from var(--MI_THEME-accent) srgb r g b / 0.6);
	}

	&.itemFailed {
		box-shadow: inset 0 0 0 1px color(from var(--MI_THEME-error) srgb r g b / 0.7);
	}
}

.item.itemTouchDragging {
	z-index: 4;
	cursor: grabbing;
	pointer-events: none;
	transform: translate(var(--grid-drag-x, 0), var(--grid-drag-y, 0)) scale(1.04);
	transition: none;
	box-shadow: 0 16px 36px color(from #000 srgb r g b / 0.28);
}

.item.itemTouchDropTarget {
	box-shadow: inset 0 0 0 2px color(from var(--MI_THEME-accent) srgb r g b / 0.7);
}

.menuButton {
	position: absolute;
	right: 6px;
	top: 6px;
	z-index: 3;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 28px;
	height: 28px;
	padding: 0;
	border-radius: 999px;
	background: transparent;
	color: rgba(255, 255, 255, 0.96);
	box-shadow: none;
	opacity: 0.58;
	transition: transform 0.16s ease, opacity 0.16s ease;

	> i {
		font-size: 1.15rem;
		filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.4));
	}

	&:hover,
	&:focus-visible {
		opacity: 0.92;
		transform: scale(1.08);
	}
}

.itemThumbnail {
	position: relative;
	z-index: 1;
	width: 100%;
	height: 100%;
	background-color: var(--MI_THEME-bg);
	background-size: cover;
	background-position: center;
	background-repeat: no-repeat;
	pointer-events: none;
}

.itemThumbnail video { width: 100%; height: 100%; object-fit: cover; }
.itemFallback {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 2rem;
	color: color(from var(--MI_THEME-fg) srgb r g b / 0.5);
	pointer-events: none;
}

.itemSensitive {
	position: absolute;
	top: 10px;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 28px;
	height: 28px;
	border-radius: 999px;
	backdrop-filter: blur(10px);
	background: color(from var(--MI_THEME-bg) srgb r g b / 0.7);
	color: #fff;
	pointer-events: none;
}

.itemSensitive {
	left: 10px;
	color: var(--MI_THEME-warn);
}

.root:not(.composer) {
	.items { max-width: 100%; flex-direction: column; gap: 0; }
	.items > * { width: 100%; max-width: 100%; flex: none; padding: 0; }
	.item {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 86px;
		aspect-ratio: auto;
		border-radius: 0;
		border-bottom: 1px solid var(--MI_THEME-divider);
	}
	.itemThumbnail { width: 60px; height: 60px; flex: none; border-radius: 12px; overflow: clip; }
	.item.addButton { min-height: 48px; color: var(--MI_THEME-accent); font-size: 1rem; }
	.menuButton { position: static; width: 44px; height: 44px; flex: none; background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); }
}

.fileInfo {
	flex: 1;
	min-width: 0;
	text-align: start;
	display: grid;
	gap: 6px;

	small { opacity: .8; }
	[role=alert] { color: var(--MI_THEME-error); }
}

.addButton {
	display: flex;
	align-items: center;
	justify-content: center;
	color: color(from var(--MI_THEME-fg) srgb r g b / 0.65);
	background:
		linear-gradient(var(--MI_THEME-panel), var(--MI_THEME-panel)) padding-box,
		linear-gradient(135deg, color(from var(--MI_THEME-accent) srgb r g b / 0.4), color(from var(--MI_THEME-fg) srgb r g b / 0.15)) border-box;
	border: 1px dashed transparent;
	cursor: pointer;
	font-size: 2rem;

	&:hover {
		color: var(--MI_THEME-accent);
	}
}

@keyframes stripe {
	0% { background-position-x: 0; }
	100% { background-position-x: -25px; }
}

@media (max-width: 420px) {
	.items {
		max-width: 100%;
	}
}

@include tiles.composer-tiles(items);
</style>
