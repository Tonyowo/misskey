<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div :class="tools.page">
		<div class="_gaps_m">
			<MkKeyValue v-if="instance.maintainerName" :copy="instance.maintainerName">
				<template #key>{{ i18n.ts.administrator }}</template>
				<template #value>
					{{ instance.maintainerName }}
				</template>
			</MkKeyValue>
			<MkKeyValue v-if="instance.maintainerEmail" :copy="instance.maintainerEmail">
				<template #key>{{ i18n.ts.contact }}</template>
				<template #value>
					{{ instance.maintainerEmail }}
				</template>
			</MkKeyValue>
			<MkKeyValue v-if="instance.inquiryUrl" :copy="instance.inquiryUrl">
				<template #key>{{ i18n.ts.inquiry }}</template>
				<template #value>
					<MkLink :url="instance.inquiryUrl" target="_blank">{{ instance.inquiryUrl }}</MkLink>
				</template>
			</MkKeyValue>
			<MkInfo v-if="!instance.maintainerEmail && !instance.inquiryUrl">{{ i18n.ts._toolbox.noContact }}</MkInfo>
			<MkFolder @opened="onOpened">
				<template #icon><i class="ti ti-report-search"></i></template>
				<template #label>{{ i18n.ts.deviceInfo }}</template>
				<template #caption>{{ i18n.ts.deviceInfoDescription }}</template>
				<MkLoading v-if="userEnv == null" />
				<MkCode v-else lang="json" :code="JSON.stringify(userEnv, null, 2)" style="max-height: 300px; overflow: auto;"/>
			</MkFolder>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import tools from './tools.module.scss';
import { ref } from 'vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { definePage } from '@/page.js';
import { getUserEnvironment } from '@/utility/get-user-environment.js';
import type { UserEnvironment } from '@/utility/get-user-environment.js';
import MkKeyValue from '@/components/MkKeyValue.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkLink from '@/components/MkLink.vue';
import MkCode from '@/components/MkCode.vue';

const userEnv = ref<UserEnvironment | null>(null);

async function onOpened() {
	if (userEnv.value == null) {
		userEnv.value = await getUserEnvironment();
	}
}

definePage(() => ({
	title: i18n.ts.inquiry,
	icon: 'ti ti-help-circle',
}));
</script>
