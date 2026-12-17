<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div :class="tools.page">
		<div class="_gaps_m">
			<MkInfo>{{ labels.request }}</MkInfo>
			<div class="_gaps_m">
				<MkInput v-model="endpoint" :datalist="endpoints" @update:modelValue="onEndpointChange()">
					<template #label>{{ labels.endpoint }}</template>
				</MkInput>
				<MkTextarea v-model="body" code>
					<template #label>{{ labels.params }} (JSON / JSON5)</template>
				</MkTextarea>
				<MkSwitch v-model="withCredential">
					{{ labels.credentials }}
				</MkSwitch>
				<MkButton primary rounded :class="tools.primary" :disabled="sending || !endpoint.trim()" @click="send">
					<template v-if="sending"><MkEllipsis/></template>
					<template v-else><i class="ti ti-send"></i> {{ i18n.ts.send }}</template>
				</MkButton>
			</div>
			<div v-if="res" aria-live="polite">
				<MkTextarea v-model="res" code readonly tall>
					<template #label>{{ labels.response }}</template>
				</MkTextarea>
			</div>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import tools from './tools.module.scss';
import { ref, computed } from 'vue';
import JSON5 from 'json5';
import type { Endpoints } from 'misskey-js';
import { i18n } from '@/i18n.js';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';

const labels = i18n.ts._toolbox;
const body = ref('{}');
const endpoint = ref('');
const endpoints = ref<string[]>([]);
const sending = ref(false);
const res = ref('');
const withCredential = ref(true);

misskeyApi('endpoints').then(endpointResponse => {
	endpoints.value = endpointResponse;
});

async function send() {
	if (sending.value || !endpoint.value.trim()) return;
	let requestBody;
	try {
		requestBody = JSON5.parse(body.value);
		if (!requestBody || Array.isArray(requestBody) || typeof requestBody !== 'object') throw new Error();
	} catch {
		res.value = labels.badParams;
		return;
	}

	sending.value = true;
	try {
		const response = await misskeyApi(endpoint.value.trim() as keyof Endpoints, requestBody, requestBody.i || (withCredential.value ? undefined : null));
		res.value = JSON5.stringify(response ?? null, null, 2);
	} catch (err) {
		res.value = JSON5.stringify(err, null, 2);
	} finally {
		sending.value = false;
	}
}

function onEndpointChange() {
	const selected = endpoint.value;
	const original = body.value;
	if (!endpoints.value.includes(selected)) return;
	misskeyApi('endpoint', { endpoint: selected }, withCredential.value ? undefined : null).then(resp => {
		if (selected !== endpoint.value || original !== body.value) return;
		if (resp == null) {
			body.value = '{}';
			return;
		}

		const endpointBody = {} as Record<string, unknown>;
		for (const p of resp.params) {
			endpointBody[p.name] =
				p.type === 'String' ? '' :
				p.type === 'Number' ? 0 :
				p.type === 'Boolean' ? false :
				p.type === 'Array' ? [] :
				p.type === 'Object' ? {} :
				null;
		}
		body.value = JSON5.stringify(endpointBody, null, 2);
	}).catch(() => { /* Manual parameter entry remains available. */ });
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: labels.api,
	icon: 'ti ti-terminal-2',
}));
</script>
