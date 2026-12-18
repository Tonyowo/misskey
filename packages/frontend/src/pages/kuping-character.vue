<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<XTopic v-if="work && role && tag" :key="work.id + ':' + role.id" :tag="tag" :origin="work" :role="role"/>
<PageWithHeader v-else>
	<div :class="feed.feed">
		<MkLoading v-if="loading"/>
		<MkError v-else-if="failed" @retry="load"/>
		<div v-else class="_panel _gaps" :class="$style.empty">
			{{ i18n.ts._kuping.castMissing }}
			<MkA class="_link" :to="work ? '/works/' + work.id : '/works'">{{ work?.title ?? i18n.ts._kuping.explore }}</MkA>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { topicName } from '@/utility/community-topics.js';
import XTopic from './tag.vue';
import feed from './community-feed.module.scss';

const props = defineProps<{ workId: string; characterId: string }>();
const work = shallowRef<entities.WorksShowResponse>();
const role = computed(() => work.value?.cast?.find(c => String(c.id) === props.characterId));
const tag = computed(() => {
	const r = role.value;
	const w = work.value;
	if (!w || !r) return null;
	const key = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
	const name = key(r.name);
	const unique = name && !/^ep[0-9]+$/.test(name) && w.cast.filter(c => key(c.name) === name).length === 1;
	return (unique && topicName(w.tag + '_' + name)) || 'bgm_' + r.id + '_' + w.id.replaceAll('-', '');
});
const loading = ref(true);
const failed = ref(false);
let request: AbortController | undefined;

async function load() {
	request?.abort();
	const current = new AbortController();
	request = current;
	const timeout = window.setTimeout(() => current.abort(), 15000);
	work.value = undefined;
	failed.value = false;
	loading.value = true;
	try {
		if (!/^[1-9]\d{0,9}$/.test(props.characterId)) return;
		const result = await misskeyApi('works/show', { workId: props.workId, characterId: Number(props.characterId) }, undefined, current.signal);
		if (request === current) work.value = result;
	} catch (err) {
		if (request === current) failed.value = !(err && typeof err === 'object' && 'code' in err && ['NO_SUCH_WORK', 'INVALID_PARAM'].includes(String(err.code)));
	} finally {
		window.clearTimeout(timeout);
		if (request === current) loading.value = false;
	}
}

watch(() => [props.workId, props.characterId], load, { immediate: true });
onUnmounted(() => request?.abort());
</script>

<style lang="scss" module>
.empty { padding: 20px; }
</style>
