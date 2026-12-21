<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.bg" aria-hidden="true">
	<MkFeaturedPhotos v-if="instance.backgroundImageUrl" :class="$style.wallpaper"/>
	<img v-else :class="$style.wallpaper" src="/client-assets/wowcool-cover.jpg" alt="" fetchpriority="high"/>
</div>
<div :class="$style.powered">
	<span>{{ i18n.ts._communityLayout.poweredBy }}</span>
	<span :class="$style.wordmark" role="img" aria-label="Misskey"></span>
</div>
</template>

<script lang="ts" setup>
import MkFeaturedPhotos from '@/components/MkFeaturedPhotos.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
</script>

<style lang="scss" module>
.bg {
	position: fixed;
	inset: 0;
	z-index: -1;
	pointer-events: none;
	background: var(--MI_THEME-bg);

	&::before, &::after {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--MI_THEME-wallpaperTint, var(--MI_THEME-brand, var(--MI_THEME-accent)));
	}

	&::before {
		opacity: .46;
		clip-path: polygon(0 0, 43% 0, 18% 100%, 0 100%);
	}

	&::after {
		clip-path: polygon(0 0, 18% 0, 33% 100%, 0 100%);
		opacity: .22;
	}
}

.wallpaper {
	position: absolute;
	inset: 0;
	z-index: -1;

	@media (min-width: 961px) {
		left: -6%;
		background-position: 53% center;
		filter: saturate(.89);
		opacity: .93;
	}
}

img.wallpaper {
	width: 100%;
	height: 100%;
	object-fit: cover;
	object-position: center top;

	@media (min-width: 961px) {
		width: 106%;
		object-position: 53% center;
	}
}

.powered {
	position: fixed;
	pointer-events: none;
	transform: translateZ(0);
	z-index: 1;
	top: max(32px, env(safe-area-inset-top));
	left: max(36px, env(safe-area-inset-left));
	display: grid;
	align-content: center;
	min-height: var(--MI-touchTarget);
	gap: 2px;
	font: 600 16px/1.15 system-ui, sans-serif;
	color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
	text-shadow: 0 1px 3px color-mix(in srgb, var(--MI_THEME-fgOnWhite) 36%, transparent);

	.wordmark {
		width: 112px;
		aspect-ratio: 515 / 136;
		background: currentColor;
		mask: url('/client-assets/misskey.svg') center / contain no-repeat;
	}
}

@media (max-width: 960px) {
	.bg {
		position: absolute;
		height: clamp(230px, 57vw, 460px);
		mask-image: linear-gradient(var(--MI_THEME-fg) 60%, transparent);

		&::before {
			clip-path: polygon(0 0, 40% 0, 12% 100%, 0 100%);
		}
	}

	.wallpaper {
		background-position: center top;
	}

	.powered {
		position: absolute;
		top: calc(6px + env(safe-area-inset-top));
		left: max(18px, env(safe-area-inset-left));
		font-size: 12px;

		.wordmark {
			width: 82px;
		}
	}
}
</style>
