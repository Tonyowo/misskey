<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<MkGuestBackground/>
	<MkVisitorDashboard :class="[$style.contents, { [$style.faded]: activeAuthWindows > 0 }]" entrance :split="!simple"/>
</div>
</template>

<script lang="ts" setup>
import MkGuestBackground from '@/components/MkGuestBackground.vue';
import MkVisitorDashboard from '@/components/MkVisitorDashboard.vue';
import { activeAuthWindows } from '@/utility/feedback.js';

defineProps<{ simple?: boolean }>();
</script>

<style lang="scss" module>
.root {
	position: relative;
	isolation: isolate;
	height: 100cqh;
	overflow: auto;
	overscroll-behavior: contain;
	background: var(--MI_THEME-bg);

	@media (min-width: 961px) {
		overflow: hidden;
	}
}

.contents {
	transition: opacity 180ms ease-out;

	&.faded {
		opacity: 0;
		pointer-events: none;
	}

	position: relative;
	margin-inline: auto;
	--entrance-top: clamp(44px, 8.3vh, 98px);
	padding: var(--entrance-top) max(4vw, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(4vw, env(safe-area-inset-left));
}

@media (max-width: 960px) {
	.contents {
		padding-top: calc(max(146px, 22.6vw + 57px) + env(safe-area-inset-top));
	}
}

@media (max-height: 540px) and (orientation: landscape) {
	.contents {
		--entrance-top: calc(84px + env(safe-area-inset-top));
		padding-top: var(--entrance-top);
	}
}
</style>
