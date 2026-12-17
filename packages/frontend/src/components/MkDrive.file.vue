<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	:class="[$style.root, { [$style.tile]: tile, [$style.isSelected]: isSelected, [$style.isDisabled]: isDisabled }]"
	draggable="true"
	:title="title"
	@contextmenu.stop="onContextmenu"
	@dragstart="onDragstart"
	@dragend="onDragend"
>
	<div style="pointer-events: none;">
		<div v-if="$i?.avatarId == file.id" :class="[$style.label]">
			<span :class="$style.labelImg" aria-hidden="true"></span>
			<p :class="$style.labelText">{{ i18n.ts.avatar }}</p>
		</div>
		<div v-if="$i?.bannerId == file.id" :class="[$style.label]">
			<span :class="$style.labelImg" aria-hidden="true"></span>
			<p :class="$style.labelText">{{ i18n.ts.banner }}</p>
		</div>
		<div v-if="file.isSensitive" :class="[$style.label, $style.red]">
			<span :class="$style.labelImg" aria-hidden="true"></span>
			<p :class="$style.labelText">{{ i18n.ts.sensitive }}</p>
		</div>

		<MkDriveFileThumbnail :class="$style.thumbnail" :file="file" :fit="tile ? 'cover' : 'contain'"/>

		<p v-if="!tile || !file.thumbnailUrl" :class="$style.name">
			<span>{{ file.name.lastIndexOf('.') != -1 ? file.name.substring(0, file.name.lastIndexOf('.')) : file.name }}</span>
			<span v-if="file.name.lastIndexOf('.') != -1" style="opacity: 0.5;">{{ file.name.substring(file.name.lastIndexOf('.')) }}</span>
		</p>
	</div>
	<template v-if="tile">
		<button class="_button" :class="$style.open" :aria-label="file.name" :aria-pressed="moveSelectedFiles ? isSelected : undefined" type="button">
			<i v-if="isSelected" class="ti ti-check" aria-hidden="true"></i>
		</button>
		<button type="button" class="_button" :class="$style.more" :aria-label="i18n.ts.more" @click.stop="os.popupMenu(getDriveFileMenu(file, isSelected ? moveSelectedFiles : undefined), $event.currentTarget)">
			<i class="ti ti-dots"></i>
		</button>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import * as Misskey from 'misskey-js';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import bytes from '@/filters/bytes.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { getDriveFileMenu } from '@/utility/get-drive-file-menu.js';
import { setDragData } from '@/drag-and-drop.js';

const props = withDefaults(defineProps<{
	file: Misskey.entities.DriveFile;
	tile?: boolean;
	isSelected?: boolean;
	isDisabled?: boolean;
	moveSelectedFiles?: () => Promise<void>;
}>(), {
	moveSelectedFiles: undefined,
	isSelected: false,
	isDisabled: false,
});

const emit = defineEmits<{
	(ev: 'dragstart', dragEvent: DragEvent): void;
	(ev: 'dragend'): void;
}>();

const isDragging = ref(false);

const title = computed(() => `${props.file.name}\n${props.file.type} ${bytes(props.file.size)}`);

function onContextmenu(ev: PointerEvent) {
	// 選択中のファイルでは、「移動」で選択中のファイルをまとめて移動する
	os.contextMenu(getDriveFileMenu(props.file, props.isSelected ? props.moveSelectedFiles : undefined), ev);
}

function onDragstart(ev: DragEvent) {
	if (props.isDisabled) return;

	if (ev.dataTransfer) {
		ev.dataTransfer.effectAllowed = 'move';
		setDragData(ev, 'driveFiles', [props.file]);
	}
	isDragging.value = true;

	emit('dragstart', ev);
}

function onDragend() {
	isDragging.value = false;
	emit('dragend');
}
</script>

<style lang="scss" module>
.root {
	position: relative;
	padding: 8px 0 0 0;
	min-height: 180px;
	border-radius: 8px;
	cursor: pointer;

	&:hover {
		background: var(--MI_THEME-panelHighlight);
	}

	&:active {
		background: var(--MI_THEME-accentedBg);
	}

	&.isSelected {
		background: var(--MI_THEME-accent);

		&:hover {
			background: color-mix(in srgb, var(--MI_THEME-accent) 94%, var(--MI_THEME-fg));
		}

		&:active {
			background: color-mix(in srgb, var(--MI_THEME-accent) 88%, var(--MI_THEME-fg));
		}

		.label {
			&::before,
			&::after {
				display: none;
			}
		}

		.name {
			color: var(--MI_THEME-fgOnAccent);
		}

		.thumbnail {
			color: var(--MI_THEME-fgOnAccent);
		}
	}

	&.isDisabled {
		cursor: not-allowed;

		.thumbnail {
			opacity: 0.5;
		}

		.name {
			opacity: 0.5;
		}

		&:hover,
		&:active {
			background: none;
		}
	}
}

.label {
	--ribbon: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	position: absolute;
	top: 0;
	left: 0;
	pointer-events: none;

	&::before,
	&::after {
		content: "";
		display: block;
		position: absolute;
		z-index: 1;
		background: color-mix(in srgb, var(--ribbon) 78%, black);
	}

	&::before {
		top: 0;
		left: 57px;
		width: 28px;
		height: 8px;
	}

	&::after {
		top: 57px;
		left: 0;
		width: 8px;
		height: 28px;
	}

	&.red {
		--ribbon: var(--MI_THEME-error);
		color: var(--MI_THEME-fgOnError);
	}
}

.labelImg {
	width: 96px;
	height: 96px;
	background: var(--ribbon);
	mask: url("/client-assets/label.svg") center / contain no-repeat;
	position: absolute;
	z-index: 2;
	top: 0;
	left: 0;
}

.labelText {
	position: absolute;
	z-index: 3;
	top: 19px;
	left: -28px;
	width: 120px;
	margin: 0;
	text-align: center;
	line-height: 28px;
	transform: rotate(-45deg);
}

.thumbnail {
	width: 110px;
	height: 110px;
	margin: auto;
}

.name {
	display: block;
	margin: 8px 0 0 0;
	padding: 0 2px;
	font-size: 82%;
	text-align: center;
	word-break: break-all;
	color: var(--MI_THEME-fg);
	overflow: hidden;
}

.root.tile.isSelected .name {
	color: var(--MI_THEME-fg);
}

.root.tile {
	padding: 0;
	min-height: 0;
	aspect-ratio: 1;
	overflow: hidden;
	border-radius: 12px;

	> div:first-child, .thumbnail { width: 100%; height: 100%; }
	.name {
		position: absolute;
		inset: auto 0 0;
		background: var(--MI_THEME-panel);
		max-height: 45%;
	}
}
.open {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	&:focus-visible { outline-offset: -3px; }

	&[aria-pressed="true"] {
		border-radius: inherit;
		box-shadow: inset 0 0 0 4px var(--MI_THEME-accent);

		i {
			position: absolute;
			top: 6px;
			left: 6px;
			background: var(--MI_THEME-accent);
			color: var(--MI_THEME-fgOnAccent);
			padding: 5px;
			border-radius: 50%;
		}
	}
}
.more {
	position: absolute;
	top: 4px;
	right: 4px;
	width: 32px;
	height: 32px;
	background: var(--MI_THEME-panel);
	border-radius: 50%;
}
@media (hover: hover) {
	.tile:not(:hover, :focus-within) .more { opacity: 0; }
}
</style>
