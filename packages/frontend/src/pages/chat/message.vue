<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div :class="[tools.page, tools.group]">
		<MkLoading v-if="loading"/>
		<XMessage v-else-if="message" :key="message.id" :message="message" :ownerId="ownerId" isSearchResult standalone @deleted="onDeleted"/>
		<template v-else>
			<MkInfo>{{ unavailable ? i18n.ts._toolbox.unavailable : i18n.ts.tryAgain }}</MkInfo>
			<MkButton v-if="!unavailable" rounded :class="tools.primary" @click="load">{{ i18n.ts.retry }}</MkButton>
			<MkButton type="routerLink" to="/chat" primary rounded :class="tools.primary">{{ i18n.ts._toolbox.backToChat }}</MkButton>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, ref, watch } from 'vue';
import type * as Misskey from 'misskey-js';
import XMessage from './XMessage.vue';
import tools from '../tools.module.scss';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';

const props = defineProps<{
	messageId: string;
}>();

const loading = ref(true);
const unavailable = ref(false);
const message = ref<Misskey.entities.ChatMessage | null>(null);
const ownerId = computed(() => message.value?.toRoom?.ownerId);
let request = 0;
let active = true;

function onDeleted(id: string) {
	if (id !== props.messageId) return;
	message.value = null;
	unavailable.value = true;
}

async function load() {
	if (!active) return;
	const current = ++request;
	loading.value = true;
	message.value = null;
	try {
		const result = await misskeyApi('chat/messages/show', { messageId: props.messageId });
		if (current === request) message.value = result;
	} catch (error) {
		if (current === request) unavailable.value = (error as { code?: string } | null)?.code === 'NO_SUCH_MESSAGE';
	} finally {
		if (current === request) loading.value = false;
	}
}

watch(() => props.messageId, load, { immediate: true });

onDeactivated(() => {
	active = false;
	request++;
	message.value = null;
	loading.value = true;
});

onActivated(() => {
	if (active) return;
	active = true;
	load();
});

definePage(() => ({
	title: i18n.ts._toolbox.messageLink,
	icon: 'ti ti-message-circle',
}));
</script>
