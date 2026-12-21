<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<section class="_panel" :class="$style.controls" :aria-busy="loading">
		<div>
			<button class="_button" :aria-pressed="!week" @click="emit('change', false)">{{ labels.dayRange }}</button>
			<button class="_button" :aria-pressed="week" @click="emit('change', true)">{{ labels.weekRange }}</button>
			<button class="_button" :class="$style.rule" :aria-expanded="expanded" @click="expanded = !expanded">{{ labels.rankingRule }} <i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i></button>
			<button class="_button" :aria-label="i18n.ts.reload" :disabled="loading" @click="load"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		</div>
		<small v-if="expanded">{{ labels.rank }}</small>
	</section>
	<MkLoading v-if="loading"/>
	<MkError v-else-if="error" @retry="load"/>
	<MkResult v-else-if="!posts.length" class="_panel" type="empty" emptyIcon="ti-flame" :text="labels.empty">
		<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
	</MkResult>
	<MkNote v-for="post in posts" v-else :key="post.id" :data-scroll-anchor="post.id" :note="post" class="_panel" :homeCard="homeCard" withHardMute/>
</div>
</template>

<script lang="ts" setup>
import { onActivated, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkNote from '@/components/MkNote.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const labels = i18n.ts._communityGrowth;
const props = defineProps<{ homeCard?: boolean; week: boolean }>();
const emit = defineEmits<{ change: [week: boolean] }>();
const loading = ref(false);
const error = ref(false);
const posts = shallowRef<entities.Note[]>([]);
const expanded = ref(false);
let updated = 0;
let request: AbortController | undefined;

async function load() {
	request?.abort();
	request = new AbortController();
	const { signal } = request;
	loading.value = true;
	error.value = false;
	const controller = request;
	const timeout = window.setTimeout(() => controller.abort(), 20000);
	try {
		const result = await misskeyApi('notes/featured', { period: props.week ? 'week' : 'day', limit: 50 }, undefined, signal);
		if (request?.signal !== signal) return;
		posts.value = result;
		updated = Date.now();
	} catch {
		if (request?.signal === signal) error.value = true;
	} finally {
		window.clearTimeout(timeout);
		if (request?.signal === signal) loading.value = false;
	}
}

watch(() => props.week, load, { immediate: true });
onActivated(() => {
	if (!loading.value && Date.now() - updated >= 5 * 60000) void load();
});
onUnmounted(() => request?.abort());
</script>

<style lang="scss" module>
.controls {
	padding: 6px 12px;
	container-type: inline-size;
	box-shadow: var(--home-shadow);

	button.rule {
		margin-inline-start: auto;
		padding-inline: 3px;
		font-size: 13px;
		color: var(--MI_THEME-fg);
	}

	.rule + button {
		min-width: 44px;
		font-size: 17px;
	}

	div {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	button {
		border-radius: 20px;
		padding: 8px 10px;
		min-height: 44px;

		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: bold;
		}
	}

	@container (max-width: 330px) {
		div { gap: 0; }
		button {
			padding-inline: 6px;
			font-size: .93rem;
		}
	}

	small {
		display: block;
		padding: 6px 10px;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		line-height: 1.6;
	}
}
</style>
