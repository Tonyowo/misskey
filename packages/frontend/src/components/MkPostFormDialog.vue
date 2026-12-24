<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal
	ref="modal"
	:preferType="'dialog'"
	@click="onBgClick()"
	@closed="onModalClosed()"
	@esc="onEsc"
>
	<MkPostForm
		ref="form"
		:class="$style.form"
		:style="[bounds, { '--compose-viewport': bounds?.height }]"
		class="_popup"
		v-bind="props"
		dialogMode
		autofocus
		freezeAfterPosted
		@posted="onPosted"
		@cancel="_close()"
		@draftBox="_close(true)"
		@esc="_close()"
	/>
</MkModal>
</template>

<script lang="ts" setup>
import { onMounted, onBeforeUnmount, ref, useTemplateRef } from 'vue';
import type { PostFormProps } from '@/types/post-form.js';
import { viewportBounds } from '@/pages/chat/mobile-layout.js';
import { mainRouter } from '@/router.js';
import MkModal from '@/components/MkModal.vue';
import MkPostForm from '@/components/MkPostForm.vue';

const props = withDefaults(defineProps<PostFormProps & {
	instant?: boolean;
	fixed?: boolean;
	autofocus?: boolean;
}>(), {
	initialLocalOnly: undefined,
});

const emit = defineEmits<{
	(ev: 'closed'): void;
}>();

const modal = useTemplateRef('modal');
const form = useTemplateRef('form');
const bounds = ref<ReturnType<typeof viewportBounds>>();
const viewport = window.visualViewport;

function updateBounds() {
	bounds.value = viewport && window.matchMedia('(max-width: 600px), (max-height: 500px) and (pointer: coarse)').matches ? viewportBounds(viewport) : undefined;
}

onMounted(() => {
	updateBounds();
	viewport?.addEventListener('resize', updateBounds);
	viewport?.addEventListener('scroll', updateBounds);
});

onBeforeUnmount(() => {
	viewport?.removeEventListener('resize', updateBounds);
	viewport?.removeEventListener('scroll', updateBounds);
});

function onPosted() {
	modal.value?.close({
		useSendAnimation: true,
	});
}

let closing = false;

async function _close(draftBox = false) {
	if (closing) return;
	closing = true;
	if (!await form.value?.canClose()) {
		closing = false;
		return;
	}
	form.value?.abortUploader();
	modal.value?.close();
	if (draftBox) mainRouter.push('/my/drafts');
}

function onEsc() {
	if (form.value?.dismissEmoji()) return;
	_close();
}

function onBgClick() {
	_close();
}

function onModalClosed() {
	emit('closed');
}
</script>

<style lang="scss" module>
.form {
	width: 100%;
	max-width: 640px;
	margin: auto;
	border-radius: 20px;

	@media (max-width: 600px), (max-height: 500px) and (pointer: coarse) {
		position: absolute;
		inset: 0 0 auto;
		max-width: none;
		height: 100%;
		border-radius: 0;
	}
}
</style>
