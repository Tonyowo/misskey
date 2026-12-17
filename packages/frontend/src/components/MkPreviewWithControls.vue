<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div :class="$style.container">
		<div :class="$style.preview">
			<div :class="$style.previewContent">
				<slot name="preview"></slot>
			</div>
			<div v-if="previewLoading" :class="$style.previewLoading">
				<MkLoading/>
			</div>
		</div>
		<div :class="$style.controls">
			<slot name="controls"></slot>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>

const props = withDefaults(defineProps<{
	previewLoading?: boolean;
}>(), {
	previewLoading: false,
});

defineSlots<{
	preview: () => any;
	controls: () => any;
}>();
</script>

<style lang="scss" module>
.root {
	container-type: inline-size;
	height: 100%;
}

.container {
	height: 100%;
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(330px, 40%);
}

.preview {
	position: relative;
	background-color: var(--MI_THEME-bg);
	border-radius: 14px;
	overflow: clip;
	margin: 16px;
	min-height: 0;
	min-width: 0;
}

.previewContent {
	position: relative;
	width: 100%;
	height: 100%;
	overflow: clip;
}

.previewLoading {
	position: absolute;
	inset: 0;
	background-color: color(from var(--MI_THEME-panel) srgb r g b / 0.7);
	display: flex;
	justify-content: center;
	align-items: center;
}

.controls {
	min-height: 0;
	overflow-y: auto;
	overscroll-behavior: contain;
}

@container (max-width: 700px) {
	.container {
		grid-template-columns: 1fr;
		grid-template-rows: minmax(0, 45%) minmax(0, 1fr);
	}
}
</style>
