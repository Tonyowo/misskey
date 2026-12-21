<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" :class="$style.root">
	<div v-if="!showing" :class="$style.placeholder"></div>
	<slot v-else></slot>
</div>
</template>

<script lang="ts" setup>
import { onMounted, onBeforeUnmount, ref, useTemplateRef } from 'vue';

const rootEl = useTemplateRef('rootEl');
const showing = ref(typeof IntersectionObserver === 'undefined');
let observer: IntersectionObserver | undefined;

onMounted(() => {
	if (showing.value || !rootEl.value) return;
	observer = new IntersectionObserver(entries => {
		if (!entries.some(entry => entry.isIntersecting)) return;
		showing.value = true;
		observer?.disconnect();
	});
	observer.observe(rootEl.value);
});

onBeforeUnmount(() => observer?.disconnect());
</script>

<style lang="scss" module>
.root {
	display: block;
}

.placeholder {
	display: block;
	min-height: 150px;
}
</style>
