<!--
SPDX-FileCopyrightText: syuilo and other misskey contributors
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div :class="tools.page">
		<form v-if="state === 'done'" class="_gaps_m" @submit.prevent="lookup">
			<MkInput v-model="query" :placeholder="i18n.ts._communityPanel.lookup" autofocus>
				<template #label>{{ i18n.ts._communityPanel.lookup }}</template>
				<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
			</MkInput>
			<MkButton type="submit" primary full rounded :disabled="!query.trim()">{{ i18n.ts.lookup }}</MkButton>
			<div class="_buttonsCenter">
				<MkButton type="button" rounded @click="close">{{ i18n.ts.close }}</MkButton>
				<MkButton type="button" rounded @click="goToMisskey">{{ i18n.ts.home }}</MkButton>
			</div>
		</form>
		<div v-else class="_fullInfo">
			<MkLoading/>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import tools from './tools.module.scss';
import { computed, ref } from 'vue';
import * as Misskey from 'misskey-js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { isLocalLookup } from '@/utility/local-lookup.js';
import { instance } from '@/instance.js';
import { definePage } from '@/page.js';
import { mainRouter } from '@/router.js';
import MkInput from '@/components/MkInput.vue';
import MkButton from '@/components/MkButton.vue';

const state = ref<'fetching' | 'done'>('fetching');

const params = new URL(window.location.href).searchParams;
const query = ref(params.get('uri') ?? params.get('acct') ?? '');

function lookup() {
	let uri = query.value.trim();
	if (!uri) {
		state.value = 'done';
		return;
	}

	if (instance.federation === 'none' && !isLocalLookup(uri)) {
		state.value = 'done';
		os.alert({ type: 'info', text: i18n.ts._communityLayout.localOnly });
		return;
	}
	state.value = 'fetching';
	let promise: Promise<unknown>;

	if (uri.startsWith('https://')) {
		promise = misskeyApi('ap/show', {
			uri,
		}).then(res => {
			if (res.type === 'User') {
				mainRouter.replace('/@:acct/:page?', {
					params: {
						acct: res.object.host != null ? `${res.object.username}@${res.object.host}` : res.object.username,
					},
				});
			} else if (res.type === 'Note') {
				mainRouter.replace('/notes/:noteId/:initialTab?', {
					params: {
						noteId: res.object.id,
					},
				});
			} else {
				os.alert({
					type: 'error',
					text: i18n.ts.noSuchUser,
				});
			}
		});
	} else {
		if (uri.startsWith('acct:')) {
			uri = uri.slice(5);
		}
		promise = misskeyApi('users/show', Misskey.acct.parse(uri)).then(user => {
			mainRouter.replace('/@:acct/:page?', {
				params: {
					acct: user.host != null ? `${user.username}@${user.host}` : user.username,
				},
			});
		});
	}

	os.promiseDialog(promise.finally(() => {
		state.value = 'done';
	}), null, null, i18n.ts.fetchingAsApObject);
}

function close(): void {
	window.close();

	// 閉じなければ100ms後タイムラインに
	window.setTimeout(() => {
		window.location.href = '/';
	}, 100);
}

function goToMisskey(): void {
	window.location.href = '/';
}

lookup();

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage({
	title: i18n.ts.lookup,
	icon: 'ti ti-world-search',
});
</script>
