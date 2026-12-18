<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="!hide && (failed || !url)" :class="$style.failed" data-note-click-ignore>
	<span role="status"><i class="ti ti-photo-off" aria-hidden="true"></i> {{ i18n.ts._communityViewing.imageUnavailable }}</span>
	<div v-if="controls" :class="$style.failedActions">
		<button v-if="url" class="_button" type="button" @click.stop.prevent="failed = false"><i class="ti ti-refresh" aria-hidden="true"></i> {{ i18n.ts.retry }}</button>
		<button v-if="disableImageLink" class="_button" type="button" @click.stop.prevent="onClick">{{ i18n.ts._communityViewing.originalImage }}</button>
		<a v-else-if="image.url" :href="image.url" target="_blank" rel="noopener noreferrer" @click.stop>{{ i18n.ts._communityViewing.originalImage }}</a>
	</div>
</div>
<div v-else :class="[hide ? $style.hidden : $style.visible, (image.isSensitive && prefer.s.highlightSensitiveMedia) && $style.sensitive]" :tabindex="disableImageLink ? 0 : undefined" :role="disableImageLink ? 'button' : undefined" :aria-label="image.comment ?? image.name" @click="onClick" @keydown.enter.self.prevent="onClick" @keydown.space.self.prevent="onClick" @contextmenu.stop="openFileMenu($event, true)">
	<component
		:is="disableImageLink ? 'div' : 'a'"
		v-bind="disableImageLink ? {
			title: image.name,
			class: [$style.imageContainer, { [$style.tall]: tall }],
		} : {
			title: image.name,
			class: [$style.imageContainer, { [$style.tall]: tall }],
			href: image.url,
			style: 'cursor: zoom-in;'
		}"
	>
		<MkImgWithBlurhash
			v-if="prefer.s.enableHighQualityImagePlaceholders"
			:hash="image.blurhash"
			:src="hide ? null : url"
			:loading="priority ? 'eager' : 'lazy'"
			:fetchpriority="priority ? 'high' : undefined"
			:forceBlurhash="hide"
			:cover="hide || cover || tall"
			:alt="image.comment || image.name"
			:title="image.comment || image.name"
			:width="image.properties.width"
			:height="image.properties.height"
			:style="hide ? 'filter: brightness(0.7);' : null"
			:class="$style.image"
			:marker="marker"
			@error="failed = true"
		/>
		<div
			v-else-if="hide"
			:title="image.comment || image.name"
			:style="hide ? 'background: #888;' : null"
			:class="$style.image"
		></div>
		<img
			v-else
			:src="url"
			:loading="priority ? 'eager' : 'lazy'"
			:fetchpriority="priority ? 'high' : undefined"
			decoding="async"
			:alt="image.comment || image.name"
			:title="image.comment || image.name"
			:class="$style.image"
			:data-marker="marker"
			@error="failed = true"
		/>
	</component>
	<template v-if="hide">
		<div :class="$style.hiddenText">
			<div :class="$style.hiddenTextWrapper">
				<b v-if="image.isSensitive" style="display: block;"><i class="ti ti-eye-exclamation"></i> {{ i18n.ts.sensitive }}{{ prefer.s.dataSaver.media ? ` (${i18n.ts.image}${image.size ? ' ' + bytes(image.size) : ''})` : '' }}</b>
				<b v-else style="display: block;"><i class="ti ti-photo"></i> {{ prefer.s.dataSaver.media && image.size ? bytes(image.size) : i18n.ts.image }}</b>
				<span v-if="controls" style="display: block;">{{ i18n.ts.clickToShow }}</span>
			</div>
		</div>
	</template>
	<template v-else>
		<div :class="$style.indicators">
			<div v-if="['image/gif', 'image/apng'].includes(image.type)" :class="$style.indicator">GIF</div>
			<div v-if="tall" :class="$style.indicator">{{ i18n.ts._communityContent.tall }}</div>
			<div v-if="showControls && image.comment" :class="$style.indicator">ALT</div>
			<div v-if="image.isSensitive" :class="$style.indicator" style="color: var(--MI_THEME-warn);" :title="i18n.ts.sensitive"><i class="ti ti-eye-exclamation"></i></div>
		</div>
		<span v-if="positionLabel" :class="[$style.indicator, $style.position, { [$style.coverBadge]: coverBadge }]"><i v-if="coverBadge" class="ti ti-photo" aria-hidden="true"></i>{{ positionLabel }}</span>
		<button v-if="showControls" data-timeline-menu :aria-label="i18n.ts.more" :class="[$style.menu, $style.menuBottom]" class="_button" @click.stop="openFileMenu($event, false)"><i class="ti ti-dots" style="vertical-align: middle;" aria-hidden="true"></i></button>
		<button v-if="showControls" :aria-label="i18n.ts.hide" :class="[$style.menu, $style.menuTop]" class="_button" @click.stop="hide = true"><i class="ti ti-eye-off" style="vertical-align: middle;" aria-hidden="true"></i></button>
	</template>
</div>
</template>

<script lang="ts" setup>
import { watch, ref, computed, inject } from 'vue';
import * as Misskey from 'misskey-js';
import type { MediaComponentExposes } from '@/types/media-component.js';
import { getStaticImageUrl } from '@/utility/media-proxy.js';
import bytes from '@/filters/bytes.js';
import MkImgWithBlurhash from '@/components/MkImgWithBlurhash.vue';
import { isTallImage } from '@/utility/community-content.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { shouldHideFileByDefault, canRevealFile } from '@/utility/sensitive-file.js';
import { timelineMediaState } from '@/composables/timeline-window.js';
import { getFileMenu } from '@/utility/get-file-menu.js';

const props = withDefaults(defineProps<{
	priority?: boolean;
	image: Misskey.entities.DriveFile;
	raw?: boolean;
	cover?: boolean;
	disableImageLink?: boolean;
	controls?: boolean;
	showControls?: boolean;
	positionLabel?: string;
	coverBadge?: boolean;
	marker?: string;
}>(), {
	cover: false,
	disableImageLink: false,
	controls: true,
	showControls: true,
});

const emit = defineEmits<{
	(event: 'mediaClick', ev: PointerEvent | KeyboardEvent): void;
}>();

const timeline = inject(timelineMediaState, null);
const hide = ref(true);
const tall = computed(() => !hide.value && isTallImage(props.image.properties));

const url = computed(() => (props.raw || prefer.s.loadRawImages)
	? props.image.url
	: prefer.s.disableShowingAnimatedImages
		? getStaticImageUrl(props.image.url)
		: props.image.thumbnailUrl || props.image.url,
);

const failed = ref(false);
watch([url, hide, () => props.image.id], () => {
	failed.value = false;
});

async function onClick(ev: PointerEvent | KeyboardEvent) {
	if (!props.controls) {
		emit('mediaClick', ev);
		return;
	}

	if (hide.value) {
		ev.stopPropagation();
		if (!(await canRevealFile(props.image))) {
			return;
		}

		timeline?.keep();
		hide.value = false;
	} else {
		emit('mediaClick', ev);
	}
}

// Plugin:register_note_view_interruptor を使って書き換えられる可能性があるためwatchする
watch(() => props.image, (newImage) => {
	hide.value = shouldHideFileByDefault(newImage);
}, {
	deep: true,
	immediate: true,
});

async function openFileMenu(ev: PointerEvent, context: boolean) {
	const menu = getFileMenu(props.image, newHide => {
		if (newHide !== hide.value) timeline?.keep();
		hide.value = newHide;
	});
	timeline?.menu(true);
	try {
		if (context) await os.contextMenu(menu, ev);
		else await os.popupMenu(menu, ev.currentTarget ?? ev.target);
	} finally {
		timeline?.menu(false);
	}
}

defineExpose<MediaComponentExposes>({
	isRevealed: () => !hide.value,
});
</script>

<style lang="scss" module>
.failed {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: safe center;
	width: 100%;
	height: 100%;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	font-size: 0.85em;
	text-align: center;
	overflow: auto;
}

.failedActions {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	position: relative;
	z-index: 2;

	> button, > a {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 44px;
		padding-inline: 10px;
		color: var(--MI_THEME-accent);
	}
}

.hidden {
	position: relative;
}

.sensitive {
	position: relative;

	&::after {
		content: "";
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		border-radius: inherit;
		box-shadow: inset 0 0 0 4px var(--MI_THEME-warn);
	}
}

.hiddenText {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
	z-index: 1;
	display: flex;
	justify-content: center;
	align-items: center;
	cursor: pointer;
}

.hiddenTextWrapper {
	display: table-cell;
	text-align: center;
	font-size: 0.8em;
	color: #fff;
}

.visible {
	position: relative;
	//box-shadow: 0 0 0 1px var(--MI_THEME-divider) inset;
	background: var(--MI_THEME-bg);
	background-size: 16px 16px;
}

html[data-color-scheme=dark] .visible {
	--c: rgb(255 255 255 / 2%);
	background-image: linear-gradient(45deg, var(--c) 16.67%, var(--MI_THEME-bg) 16.67%, var(--MI_THEME-bg) 50%, var(--c) 50%, var(--c) 66.67%, var(--MI_THEME-bg) 66.67%, var(--MI_THEME-bg) 100%);
}

html[data-color-scheme=light] .visible {
	--c: rgb(0 0 0 / 2%);
	background-image: linear-gradient(45deg, var(--c) 16.67%, var(--MI_THEME-bg) 16.67%, var(--MI_THEME-bg) 50%, var(--c) 50%, var(--c) 66.67%, var(--MI_THEME-bg) 66.67%, var(--MI_THEME-bg) 100%);
}

.menu {
	--media-menu-overlay: rgba(0, 0, 0, 0.3);
	display: block;
	position: absolute;
	background-color: var(--media-menu-overlay);
	-webkit-backdrop-filter: var(--MI-blur, blur(15px));
	backdrop-filter: var(--MI-blur, blur(15px));
	color: #fff;
	font-size: 0.8em;
	width: 28px;
	height: 28px;
	text-align: center;
}

@media (pointer: coarse), (max-width: 600px) {
	// Keep the icon at 28px. Each control owns at most half of a small tile.
	.menu {
		width: min(44px, 50%);
		height: min(44px, 50%);
		background: none;
		backdrop-filter: none;
		-webkit-backdrop-filter: none;

		> i {
			position: absolute;
			right: 0;
			width: 28px;
			line-height: 28px;
			border-radius: inherit;
			background-color: var(--media-menu-overlay);
			-webkit-backdrop-filter: var(--MI-blur, blur(15px));
			backdrop-filter: var(--MI-blur, blur(15px));
		}
	}

	.menuTop > i { top: 0; }
	.menuBottom > i { bottom: 0; }
}

.menuBottom {
	border-radius: 8px 0 8px 0;
	bottom: 0;
	right: 0;
}

.menuTop {
	border-radius: 0 8px 0 8px;
	top: 0;
	right: 0;
}

.imageContainer {
	display: block;
	overflow: hidden;
	width: 100%;
	height: 100%;
	background-position: center;
	background-size: contain;
	background-repeat: no-repeat;
}

.imageContainer.tall {
	position: relative;

	img {
		object-fit: cover;
		object-position: center top;
	}

	&::after {
		content: '';
		position: absolute;
		inset: auto 0 0;
		height: min(24%, 64px);
		background: linear-gradient(transparent, color-mix(in srgb, var(--MI_THEME-panel) 85%, transparent));
		pointer-events: none;
	}
}

.indicators {
	display: inline-flex;
	position: absolute;
	top: 10px;
	left: 10px;
	pointer-events: none;
	flex-wrap: wrap;
	gap: 3px;
}

.position {
	position: absolute;
	inset: auto 6px 6px auto;
	pointer-events: none;
}

.indicator {
	background-color: color-mix(in srgb, var(--MI_THEME-fg) 80%, transparent);
	border-radius: 6px;
	color: var(--MI_THEME-panel);
	display: inline-block;
	font-weight: bold;
	font-size: 0.8em;
	padding: 2px 5px;
}

.image {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: contain;
	object-position: center;
}

.position.coverBadge {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 7px;
	inset: auto 10px 10px auto;
	font-size: .86rem;
	font-weight: 400;
	background: rgb(12 31 48 / 75%);
	color: white;

	i { font-size: 14px; }
}
</style>
